import { randomBytes } from 'node:crypto';

import { Injectable, HttpStatus } from '@nestjs/common';
import { hash, verify } from 'argon2';

import type { Account as User, AuthUser } from '@/common/auth/auth-user';
import { permissionsFor } from '@/common/auth/permissions';
import { AppException } from '@/common/errors/app.exception';
import { type Locale, storedLocale } from '@/common/http/locale';
import { pageWindow } from '@/common/http/pagination';
import type { Prisma } from '@/generated/prisma/client';
import { PrismaService } from '@/infra/prisma/prisma.service';

import type { UserAdminUpdate, UserFilter, UserRead } from './users.schemas';

const INVITE_PASSWORD_BYTES = 32;
const UNIQUE_VIOLATION = 'P2002';
/** Checked when the email is unknown, so a miss takes as long as a wrong password. */
const DUMMY_HASH = hash('not-a-real-password');

interface NewUser {
  email: string;
  fullName: string;
  password: string;
  locale?: Locale;
}

export interface Recipient {
  email: string;
  locale: Locale;
}

/** Public API of the users module. Other modules use this, never the `user` table. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  get(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  getByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  /** Whether `password` is this account's; an unknown account still pays for one hash check. */
  async passwordMatches(user: User | null, password: string): Promise<boolean> {
    const row =
      user && (await this.prisma.user.findUnique({ where: { id: user.id }, select: { hashedPassword: true } }));
    const isMatch = await verify(row?.hashedPassword ?? (await DUMMY_HASH), password);
    return row !== null && isMatch;
  }

  /** Address and language of active accounts, for modules that email their users. */
  async recipients(ids: readonly string[]): Promise<Map<string, Recipient>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] }, isActive: true },
      select: { id: true, email: true, locale: true },
    });
    return new Map(rows.map((row) => [row.id, { email: row.email, locale: storedLocale(row.locale) }]));
  }

  async list(filter: UserFilter): Promise<{ items: User[]; total: number }> {
    const where = whereOf(filter);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageWindow(filter) }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  /** Everyone starts as a member; an admin promotes or takes access away. */
  async create(input: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({
        data: {
          email: input.email.toLowerCase(),
          fullName: input.fullName,
          hashedPassword: await hash(input.password),
          role: 'member',
          ...(input.locale && { locale: input.locale }),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException(HttpStatus.CONFLICT, 'email_taken', 'Email already registered', { field: 'email' });
      }
      throw error;
    }
  }

  /** An unusable random password: the person sets their own from the emailed link. */
  async invite(input: Omit<NewUser, 'password'> & { role: User['role'] }): Promise<User> {
    const user = await this.create({ ...input, password: randomBytes(INVITE_PASSWORD_BYTES).toString('base64url') });
    return this.prisma.user.update({
      where: { id: user.id },
      data: { role: input.role, emailVerifiedAt: new Date() },
    });
  }

  updateProfile(user: AuthUser, data: { fullName?: string | undefined }): Promise<User> {
    return this.prisma.user.update({ where: { id: user.id }, data });
  }

  async administer(id: string, changes: UserAdminUpdate, admin: AuthUser): Promise<User> {
    const user = await this.get(id);
    if (!user) throw AppException.notFound('User');
    if (user.id === admin.id) {
      // Locking yourself out leaves nobody to undo it.
      const keepsAccess =
        (changes.isActive ?? true) && permissionsFor(changes.role ?? user.role).includes('users:manage');
      if (!keepsAccess) throw AppException.forbidden('You cannot remove your own access', 'own_access_required');
    }
    // Tokens carry the version: a locked account or a narrowed role takes effect at once.
    const revokes = changes.isActive === false || (changes.role !== undefined && changes.role !== user.role);
    return this.prisma.user.update({
      where: { id },
      data: { ...changes, ...(revokes ? { tokenVersion: { increment: 1 } } : {}) },
    });
  }

  markSeen(user: User): Promise<User> {
    return this.prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  }

  markVerified(user: User): Promise<User> {
    return this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  }

  /** Replaces the password and invalidates every token issued so far. */
  async setPassword(user: User, password: string): Promise<User> {
    return this.prisma.user.update({
      where: { id: user.id },
      data: { hashedPassword: await hash(password), tokenVersion: { increment: 1 } },
    });
  }

  async setRole(user: User, role: User['role']): Promise<User> {
    return this.prisma.user.update({ where: { id: user.id }, data: { role } });
  }
}

export function toUserRead(user: User): UserRead {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    isActive: user.isActive,
    emailVerified: user.emailVerifiedAt !== null,
    lastSeenAt: user.lastSeenAt,
    role: user.role,
    permissions: [...permissionsFor(user.role)],
    createdAt: user.createdAt,
  };
}

function whereOf(filter: UserFilter): Prisma.UserWhereInput {
  const access: Record<NonNullable<UserFilter['access']>, Prisma.UserWhereInput> = {
    active: { isActive: true, lastSeenAt: { not: null } },
    invited: { isActive: true, lastSeenAt: null },
    locked: { isActive: false },
  };
  return {
    ...(filter.role ? { role: filter.role } : {}),
    ...(filter.access ? access[filter.access] : {}),
    ...(filter.q
      ? {
          OR: [
            { email: { contains: filter.q, mode: 'insensitive' } },
            { fullName: { contains: filter.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === UNIQUE_VIOLATION;
}
