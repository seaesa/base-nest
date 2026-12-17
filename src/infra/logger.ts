import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Params } from 'nestjs-pino';

import type { AppConfig } from '@/config/app-config';

const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID = 128;

/** JSON logs, one line per request, tagged with the caller's request id (or a new one). */
export function loggerParams(config: AppConfig): Params {
  return {
    pinoHttp: {
      level: config.get('LOG_LEVEL'),
      genReqId: (request: IncomingMessage, response: ServerResponse) => {
        const given = request.headers[REQUEST_ID_HEADER];
        const id = typeof given === 'string' && given.length <= MAX_REQUEST_ID ? given : randomUUID();
        response.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      autoLogging: { ignore: (request) => request.url?.endsWith('/health/live') ?? false },
    },
  };
}
