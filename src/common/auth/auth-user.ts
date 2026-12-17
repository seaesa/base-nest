import type { User } from '@/generated/prisma/client';

/** The signed-in account, loaded fresh on every request by `AuthGuard`. */
export type AuthUser = User;

declare module 'express' {
  interface Request {
    user?: AuthUser;
  }
}
