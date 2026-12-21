import type { User } from '@/generated/prisma/client';

/** A user row as queries return it: the password hash stays in the users module (global `omit`). */
export type Account = Omit<User, 'hashedPassword'>;

/** The signed-in account, loaded fresh on every request by `AuthGuard`. */
export type AuthUser = Account;

declare module 'express' {
  interface Request {
    user?: AuthUser;
  }
}
