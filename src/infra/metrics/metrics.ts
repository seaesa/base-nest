import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';

export const METRICS_PATH = '/metrics';
export const registry = new Registry();
collectDefaultMetrics({ register: registry });

const NS_PER_SECOND = 1e9;

const duration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration by route template',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

/** Labels by route template (`/tasks/:taskId`), never by raw path, so cardinality stays bounded. */
export function metricsMiddleware(request: Request, response: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  response.on('finish', () => {
    const route: unknown = request.route?.path;
    duration.observe(
      {
        method: request.method,
        route: typeof route === 'string' ? `${request.baseUrl}${route}` : 'unmatched',
        status: String(response.statusCode),
      },
      Number(process.hrtime.bigint() - start) / NS_PER_SECOND,
    );
  });
  next();
}
