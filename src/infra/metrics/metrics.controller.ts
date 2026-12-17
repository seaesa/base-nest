import { Controller, Get, Header } from '@nestjs/common';

import { Public } from '@/common/auth/public.decorator';

import { METRICS_PATH, registry } from './metrics';

/** Prometheus scrape target. Keep it off the public network (ingress rule or firewall). */
@Controller()
export class MetricsController {
  @Public()
  @Get(METRICS_PATH)
  @Header('Content-Type', registry.contentType)
  metrics(): Promise<string> {
    return registry.metrics();
  }
}
