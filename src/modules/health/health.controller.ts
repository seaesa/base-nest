import { Controller, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';

import { Endpoint } from '@/common/http/endpoint.decorator';
import type { ResultOf } from '@/common/http/route';

import { healthRoutes as r } from './health.routes';
import { HealthService } from './health.service';

@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Endpoint(r.live)
  live(): ResultOf<typeof r.live> {
    return { status: 'ok' };
  }

  @Endpoint(r.ready)
  async ready(@Res({ passthrough: true }) response: Response): Promise<ResultOf<typeof r.ready>> {
    const health = await this.health.check();
    if (health.status === 'down') response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return health;
  }
}
