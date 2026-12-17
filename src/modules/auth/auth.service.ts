import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, HttpStatus } from '@nestjs/common';
import { hash, verify } from 'argon2';
import type { Queue } from 'bullmq';

import type { AuthUser } from '@/common/auth/auth-user';
import { AppException } from '@/common/errors/app.exception';
import { type Locale, storedLocale } from '@/common/http/locale';
import { AppConfig } from '@/config/app-config';
import type { User } from '@/generated/prisma/client';
import { QUEUE, type EmailJob } from '@/infra/queue/queues';
import { UsersService } from '@/modules/users/users.service';

import { resetPasswordEmail, verifyEmail } from './auth-emails';
import { RateLimiterService } from './rate-limiter.service';
import { type TokenPair, TokensService } from './tokens.service';

const recipientOf = (user: User) => ({ email: user.email, fullName: user.fullName, locale: storedLocale(user.locale) });

/** Verified against when the email is unknown, so both cases take the same time. */
const DUMMY_HASH = hash('not-a-real-password');

@Injectable()
export class AuthService {
  // oxlint-disable-next-line max-params -- Nest injects each dependency as a constructor parameter
  constructor(
    private readonly users: UsersService,
    private readonly tokens: TokensService,
    private readonly limiter: RateLimiterService,
    private readonly config: AppConfig,
    @InjectQueue(QUEUE.email) private readonly emails: Queue<EmailJob>,
  ) {}

  async register(
    input: { email: string; fullName: string; password: string; locale: Locale },
    ip: string,
  ): Promise<TokenPair> {
    if (!this.config.get('SELF_REGISTRATION_ENABLED')) throw AppException.forbidden('Registration is closed');
    await this.limiter.hit(`register:${ip}`, this.config.get('RATE_LIMIT_REGISTER_ATTEMPTS'));
    const user = await this.users.create(input);
    await this.sendVerification(user);
    return this.tokens.issue(await this.users.markSeen(user));
  }

  async login(email: string, password: string, ip: string): Promise<TokenPair> {
    await this.limiter.hit(`login-ip:${ip}`, this.config.get('RATE_LIMIT_LOGIN_IP_ATTEMPTS'));
    await this.limiter.hit(`login:${email}`, this.config.get('RATE_LIMIT_LOGIN_ATTEMPTS'));
    const user = await this.users.getByEmail(email);
    const isValid = await verify(user?.hashedPassword ?? (await DUMMY_HASH), password);
    if (!user || !isValid) throw AppException.unauthorized('invalid_credentials', 'Wrong email or password');
    if (!user.isActive) throw AppException.unauthorized('account_disabled', 'This account is disabled');
    await this.limiter.reset(`login:${email}`);
    return this.tokens.issue(await this.users.markSeen(user));
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const { userId, version, family } = await this.tokens.rotate(refreshToken);
    const user = await this.users.get(userId);
    if (user?.tokenVersion !== version) throw AppException.unauthorized('invalid_token', 'Token is invalid or expired');
    if (!user.isActive) throw AppException.unauthorized('account_disabled', 'This account is disabled');
    return this.tokens.issue(await this.users.markSeen(user), family);
  }

  logout(refreshToken: string, allDevices: boolean): Promise<void> {
    return this.tokens.revoke(refreshToken, allDevices);
  }

  async verifyEmail(token: string): Promise<void> {
    const user = await this.userOfLink(token, 'verify-email');
    if (user.emailVerifiedAt)
      throw new AppException(HttpStatus.CONFLICT, 'email_already_verified', 'Email already verified');
    await this.users.markVerified(user);
  }

  /** Silent for unknown or verified addresses: the answer must not reveal who has an account. */
  async resendVerification(email: string): Promise<void> {
    await this.limiter.hit(`email:${email}`, this.config.get('RATE_LIMIT_EMAIL_ATTEMPTS'));
    const user = await this.users.getByEmail(email);
    if (user?.isActive && !user.emailVerifiedAt) await this.sendVerification(user);
  }

  async forgotPassword(email: string): Promise<void> {
    await this.limiter.hit(`email:${email}`, this.config.get('RATE_LIMIT_EMAIL_ATTEMPTS'));
    const user = await this.users.getByEmail(email);
    if (user?.isActive) await this.sendPasswordLink(user);
  }

  /** Also proves the address: the link reached the inbox. */
  async resetPassword(token: string, password: string): Promise<void> {
    const user = await this.userOfLink(token, 'reset-password');
    const updated = await this.users.setPassword(user, password);
    if (!updated.emailVerifiedAt) await this.users.markVerified(updated);
    await this.tokens.revokeAll(user.id);
  }

  async changePassword(user: AuthUser, current: string, next: string): Promise<void> {
    if (!(await verify(user.hashedPassword, current))) {
      throw new AppException(HttpStatus.UNPROCESSABLE_ENTITY, 'wrong_password', 'Current password is wrong', {
        field: 'currentPassword',
      });
    }
    await this.users.setPassword(user, next);
    await this.tokens.revokeAll(user.id);
  }

  async sendPasswordLink(user: User): Promise<void> {
    const token = await this.tokens.emailToken(user, 'reset-password');
    const link = this.config.get('RESET_PASSWORD_URL').replace('{token}', encodeURIComponent(token));
    await this.emails.add('send', await resetPasswordEmail(recipientOf(user), link));
  }

  private async sendVerification(user: User): Promise<void> {
    const token = await this.tokens.emailToken(user, 'verify-email');
    const link = this.config.get('VERIFY_EMAIL_URL').replace('{token}', encodeURIComponent(token));
    await this.emails.add('send', await verifyEmail(recipientOf(user), link));
  }

  private async userOfLink(token: string, purpose: 'verify-email' | 'reset-password'): Promise<User> {
    const { userId, version } = await this.tokens.spendEmailToken(token, purpose);
    const user = await this.users.get(userId);
    if (!user?.isActive || user.tokenVersion !== version) {
      throw AppException.unauthorized('invalid_token', 'Token is invalid or expired');
    }
    return user;
  }
}
