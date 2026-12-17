import { z } from 'zod';

import type { Role } from '@/generated/prisma/enums';

const ROLES = ['admin', 'manager', 'member'] as const satisfies readonly Role[];
export const roleSchema = z.enum(ROLES).meta({ id: 'Role' });

const PERMISSIONS = ['users:read', 'users:manage', 'tasks:write', 'tasks:read-all'] as const;
export const permissionSchema = z.enum(PERMISSIONS).meta({ id: 'Permission' });
export type Permission = (typeof PERMISSIONS)[number];

const MEMBER: readonly Permission[] = ['tasks:write'];
const MANAGER: readonly Permission[] = [...MEMBER, 'tasks:read-all'];

/** Each role includes the one below it. A user with no role has no permission. */
const GRANTS: Record<Role, readonly Permission[]> = {
  member: MEMBER,
  manager: MANAGER,
  admin: [...MANAGER, 'users:read', 'users:manage'],
};

export function permissionsFor(role: Role | null): readonly Permission[] {
  return role ? GRANTS[role] : [];
}
