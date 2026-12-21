import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import type { Account as User } from '@/common/auth/auth-user';
import { AppException } from '@/common/errors/app.exception';
import { AppConfig } from '@/config/app-config';
import { RedisService } from '@/infra/redis/redis.service';

type Purpose = 'access' | 'refresh' | 'verify-email' | 'reset-password';

interface Claims {
  sub: string;
  typ: Purpose;
  jti: string;
  ver: number;
  fam?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'bearer';
  expiresIn: number;
}

const REVOKED = 'revoked';
const key = {
  refresh: (jti: string) => `auth:rt:${jti}`,
  family: (family: string) => `auth:fam:${family}`,
  used: (jti: string) => `auth:used:${jti}`,
  families: (userId: string) => `auth:user:${userId}:families`,
};

/**
 * Consumes a refresh token once. A token used twice means it leaked: the whole family (every token
 * rotated from the same sign-in) is revoked. Returns 1 = ok, 0 = unknown/expired, -1 = reuse.
 */
/** CONSUME reads three keys: the refresh token, its family, and the used marker. */
const CONSUME_KEYS = 3;
const CONSUME = `
if redis.call('GET', KEYS[2]) == '${REVOKED}' then return 0 end
if redis.call('DEL', KEYS[1]) == 1 then return 1 end
if redis.call('EXISTS', KEYS[3]) == 1 then
  redis.call('SET', KEYS[2], '${REVOKED}', 'EX', ARGV[1])
  return -1
end
return 0`;

/**
 * Short-lived access JWT + rotating refresh JWT tracked in Redis (one session per sign-in).
 * Every token carries the user's `tokenVersion`; bumping it invalidates all of them at once.
 */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
    private readonly config: AppConfig,
  ) {}

  async issue(user: User, family: string = randomUUID()): Promise<TokenPair> {
    const ttl = this.config.get('REFRESH_TOKEN_TTL_SECONDS');
    const jti = randomUUID();
    await this.redis
      .multi()
      .set(key.refresh(jti), user.id, 'EX', ttl)
      .sadd(key.families(user.id), family)
      .expire(key.families(user.id), ttl)
      .exec();
    const expiresIn = this.config.get('ACCESS_TOKEN_TTL_SECONDS');
    return {
      accessToken: await this.sign(
        { sub: user.id, typ: 'access', jti: randomUUID(), ver: user.tokenVersion },
        expiresIn,
      ),
      refreshToken: await this.sign({ sub: user.id, typ: 'refresh', jti, ver: user.tokenVersion, fam: family }, ttl),
      tokenType: 'bearer',
      expiresIn,
    };
  }

  /** Spends a refresh token and says who it belonged to, so the caller can issue the next pair. */
  async rotate(token: string): Promise<{ userId: string; version: number; family: string }> {
    const claims = await this.verify(token, 'refresh');
    const family = claims.fam ?? '';
    const ttl = this.config.get('REFRESH_TOKEN_TTL_SECONDS');
    const result = await this.redis.eval(
      CONSUME,
      CONSUME_KEYS,
      key.refresh(claims.jti),
      key.family(family),
      key.used(claims.jti),
      ttl,
    );
    if (result !== 1) throw invalidToken();
    await this.redis.set(key.used(claims.jti), '1', 'EX', ttl);
    return { userId: claims.sub, version: claims.ver, family };
  }

  /** Signs one device out, or every device. Unknown tokens are ignored: logout always succeeds. */
  async revoke(token: string, allDevices: boolean): Promise<void> {
    const claims = await this.verify(token, 'refresh').catch(() => null);
    if (!claims) return;
    if (allDevices) {
      await this.revokeAll(claims.sub);
      return;
    }
    await this.redis
      .multi()
      .del(key.refresh(claims.jti))
      .set(key.family(claims.fam ?? ''), REVOKED, 'EX', this.config.get('REFRESH_TOKEN_TTL_SECONDS'))
      .exec();
  }

  async revokeAll(userId: string): Promise<void> {
    const families = await this.redis.smembers(key.families(userId));
    const ttl = this.config.get('REFRESH_TOKEN_TTL_SECONDS');
    const batch = this.redis.multi();
    for (const family of families) batch.set(key.family(family), REVOKED, 'EX', ttl);
    await batch.del(key.families(userId)).exec();
  }

  /** The access token's subject and version; `AuthGuard` checks both against the database. */
  async readAccess(token: string): Promise<{ userId: string; version: number }> {
    const claims = await this.verify(token, 'access');
    return { userId: claims.sub, version: claims.ver };
  }

  /** A link token for email: verify an address or reset a password. */
  emailToken(user: User, purpose: 'verify-email' | 'reset-password'): Promise<string> {
    const ttl = this.config.get(purpose === 'verify-email' ? 'EMAIL_TOKEN_TTL_SECONDS' : 'RESET_TOKEN_TTL_SECONDS');
    return this.sign({ sub: user.id, typ: purpose, jti: randomUUID(), ver: user.tokenVersion }, ttl);
  }

  /** Reads a link token and spends it: a second click fails. */
  async spendEmailToken(
    token: string,
    purpose: 'verify-email' | 'reset-password',
  ): Promise<{ userId: string; version: number }> {
    const claims = await this.verify(token, purpose);
    const ttl = this.config.get('EMAIL_TOKEN_TTL_SECONDS');
    const first = await this.redis.set(key.used(claims.jti), '1', 'EX', ttl, 'NX');
    if (first !== 'OK') throw invalidToken();
    return { userId: claims.sub, version: claims.ver };
  }

  private sign(claims: Claims, expiresIn: number): Promise<string> {
    return this.jwt.signAsync({ ...claims }, { expiresIn });
  }

  private async verify(token: string, purpose: Purpose): Promise<Claims> {
    const claims = await this.jwt.verifyAsync<Claims>(token).catch(() => null);
    if (claims?.typ !== purpose) throw invalidToken();
    return claims;
  }
}

function invalidToken(): AppException {
  return AppException.unauthorized('invalid_token', 'Token is invalid or expired');
}
