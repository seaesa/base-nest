import { z } from 'zod';

import { permissionSchema, roleSchema } from '@/common/auth/permissions';
import { filledText } from '@/common/http/filled-text';
import { pageQuerySchema, pageSchema } from '@/common/http/pagination';

const NAME_MAX = 255;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

export const emailSchema = z
  .email()
  .max(NAME_MAX)
  .transform((value) => value.toLowerCase());
export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);
const fullNameSchema = filledText().max(NAME_MAX);

/** Whether a person can sign in: invited until their first sign-in, locked by an admin. */
const ACCESS = ['active', 'invited', 'locked'] as const;
const accessSchema = z.enum(ACCESS).meta({ id: 'Access' });

export const userReadSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    fullName: z.string(),
    isActive: z.boolean(),
    emailVerified: z.boolean(),
    lastSeenAt: z.date().nullable(),
    role: roleSchema.nullable(),
    permissions: z.array(permissionSchema),
    createdAt: z.date(),
  })
  .meta({ id: 'UserRead' });
export type UserRead = z.input<typeof userReadSchema>;

export const userCreateSchema = z
  .object({ email: emailSchema, fullName: fullNameSchema, password: passwordSchema })
  .meta({ id: 'UserCreate' });

export const userInviteSchema = z
  .object({ email: emailSchema, fullName: fullNameSchema, role: roleSchema })
  .meta({ id: 'UserInvite' });

/** PATCH: an absent field is left alone; `null` is refused because none of these can be cleared. */
export const userUpdateSchema = z.object({ fullName: fullNameSchema.optional() }).meta({ id: 'UserUpdate' });

export const userAdminUpdateSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .meta({ id: 'UserAdminUpdate' });
export type UserAdminUpdate = z.output<typeof userAdminUpdateSchema>;

export const userFilterSchema = pageQuerySchema.extend({
  q: filledText().optional(),
  role: roleSchema.optional(),
  access: accessSchema.optional(),
});
export type UserFilter = z.output<typeof userFilterSchema>;

export const userPageSchema = pageSchema(userReadSchema, 'UserPage');
export const userIdParamsSchema = z.object({ userId: z.uuid() });
