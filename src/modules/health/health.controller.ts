import { Controller, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { Endpoint } from '@/common/http/endpoint.decorator';
import { defineRoute, type ResultOf } from '@/common/http/route';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { RedisService } from '@/infra/redis/redis.service';

const SERVICE_UNAVAILABLE = 503;
const CHECK_TIMEOUT_MS = 2000;

const stateSchema = z.enum(['ok', 'down']);
const healthSchema = z
  .object({ status: stateSchema, database: stateSchema, redis: stateSchema })
  .meta({ id: 'Health' });

const routes = {
  live: defineRoute({
    method: 'GET',
    path: 'health/live',
    operationId: 'live_check',
    tag: 'health',
    auth: false,
    summary: 'Liveness: the process answers (checks nothing else)',
    response: z.object({ status: z.literal('ok') }),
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

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Endpoint(routes.live)
  live(): ResultOf<typeof routes.live> {
    return { status: 'ok' };
  }

  @Endpoint(routes.ready)
  async ready(@Res({ passthrough: true }) response: Response): Promise<ResultOf<typeof routes.ready>> {
    const [database, redis] = await Promise.all([
      probe(() => this.prisma.$queryRaw`SELECT 1`),
      probe(() => this.redis.ping()),
    ]);
    const status = database === 'ok' && redis === 'ok' ? 'ok' : 'down';
    if (status === 'down') response.status(SERVICE_UNAVAILABLE);
    return { status, database, redis };
  }
}

async function probe(check: () => Promise<unknown>): Promise<'ok' | 'down'> {
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS)),
    ]);
    return 'ok';
  } catch {
    return 'down';
  }
}
