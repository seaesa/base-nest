import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { AppException } from '@/common/errors/app.exception';
import { ROUTE_KEY } from '@/common/http/endpoint.decorator';
import type { Route } from '@/common/http/route';
import { TokensService } from '@/modules/auth/tokens.service';
import { UsersService } from '@/modules/users/users.service';

import type { AuthUser } from './auth-user';
import { permissionsFor } from './permissions';
import { PUBLIC_KEY } from './public.decorator';

const BEARER = /^Bearer (?<token>\S+)$/u;

/**
 * Global and fail-closed: a handler is protected unless its route says `auth: false` (or it is
 * `@Public()` infra). The user is re-read on every request, so a lock or role change applies at once.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;
    const route = this.reflector.get<Route | undefined>(ROUTE_KEY, context.getHandler());
    if (route?.auth === false) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const user = await this.signedIn(request);
    authorize(route, user);
    request.user = user;
    return true;
  }

  private async signedIn(request: Request): Promise<AuthUser> {
    const token = BEARER.exec(request.headers.authorization ?? '')?.groups?.token;
    if (!token) throw AppException.unauthorized('unauthorized', 'Sign in first');
    const { userId, version } = await this.tokens.readAccess(token);
    const user = await this.users.get(userId);
    if (user?.tokenVersion !== version) throw AppException.unauthorized('invalid_token', 'Token is invalid or expired');
    if (!user.isActive) throw AppException.unauthorized('account_disabled', 'This account is disabled');
    return user;
  }
}

function authorize(route: Route | undefined, user: AuthUser): void {
  if (route?.auth === 'verified' && !user.emailVerifiedAt) {
    throw AppException.forbidden('Verify your email address first', 'email_not_verified');
  }
  if (route?.permission && !permissionsFor(user.role).includes(route.permission)) throw AppException.forbidden();
}
