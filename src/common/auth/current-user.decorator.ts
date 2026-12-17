import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { AppException } from '@/common/errors/app.exception';

import type { AuthUser } from './auth-user';

/** The user `AuthGuard` attached; a route without auth that asks for it is a server bug. */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  const { user } = context.switchToHttp().getRequest<Request>();
  if (!user) throw AppException.unauthorized('unauthorized', 'Sign in first');
  return user;
});
