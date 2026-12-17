import { Injectable, HttpStatus } from '@nestjs/common';

import { AppException } from '@/common/errors/app.exception';
import { AppConfig } from '@/config/app-config';
import { RedisService } from '@/infra/redis/redis.service';

/** Fixed-window counters in Redis, shared by every API instance. */
@Injectable()
export class RateLimiterService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfig,
  ) {}

  /** Counts one attempt under `key`; over `limit` in the window answers 429 with `Retry-After`. */
  async hit(key: string, limit: number): Promise<void> {
    const window = this.config.get('RATE_LIMIT_WINDOW_SECONDS');
    const redisKey = `rl:${key}`;
    const [[, count] = [], [, ttl] = []] =
      (await this.redis.multi().incr(redisKey).expire(redisKey, window, 'NX').ttl(redisKey).exec()) ?? [];
    if (typeof count === 'number' && count > limit) {
      throw new AppException(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', 'Too many attempts, try again later', {
        headers: { 'Retry-After': String(typeof ttl === 'number' && ttl > 0 ? ttl : window) },
      });
    }
  }

  async reset(key: string): Promise<void> {
    await this.redis.del(`rl:${key}`);
  }
}
