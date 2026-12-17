import { defineRoute } from '@/common/http/route';

import { healthSchema, liveSchema } from './health.schemas';

export const healthRoutes = {
  live: defineRoute({
    method: 'GET',
    path: 'health/live',
    operationId: 'live_check',
    tag: 'health',
    auth: false,
    summary: 'Liveness: the process answers (checks nothing else)',
    response: liveSchema,
  }),
  ready: defineRoute({
    method: 'GET',
    path: 'health',
    operationId: 'health_check',
    tag: 'health',
    auth: false,
    summary: 'Readiness: 503 while Postgres or Redis is unreachable',
    response: healthSchema,
  }),
};
