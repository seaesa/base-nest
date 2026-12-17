import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { AppModule } from '@/app.module';
import { AppConfig } from '@/config/app-config';
import { METRICS_PATH, metricsMiddleware } from '@/infra/metrics/metrics';

import { buildOpenApi, mountedRoutes } from './common/http/openapi';

/** The version lives in the path: a breaking change ships as `/api/v2` beside v1. */
const API_PREFIX = '/api/v1';
const OPENAPI_PATH = '/openapi.json';
const BODY_LIMIT = '1mb';

/** Everything `main.ts` and the e2e tests share, so tests run the real HTTP stack. */
export function setupHttp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);
  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS'));
  app.disable('x-powered-by');
  app.use(helmet(), compression(), metricsMiddleware);
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.setGlobalPrefix(API_PREFIX, { exclude: [METRICS_PATH] });
  app.enableCors({ origin: config.get('CORS_ORIGINS'), maxAge: 600 });
  app.enableShutdownHooks();
  serveOpenApi(app);
}

export function openApiOf(): Record<string, unknown> {
  return buildOpenApi(mountedRoutes(AppModule), { title: 'Base API', version: '1.0.0', prefix: API_PREFIX });
}

/** `GET /openapi.json`: the contract clients generate their SDK from. */
function serveOpenApi(app: INestApplication): void {
  const document = openApiOf();
  app.getHttpAdapter().get(OPENAPI_PATH, (_request: unknown, response: { json: (body: unknown) => void }) => {
    response.json(document);
  });
}
