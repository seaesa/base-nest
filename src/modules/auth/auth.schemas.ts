import { z } from 'zod';

import { emailSchema, passwordSchema } from '@/modules/users/users.schemas';

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string()
      .min(1)
      .max(passwordSchema.maxLength ?? 0),
  })
  .meta({ id: 'LoginRequest' });

export const refreshSchema = z.object({ refreshToken: z.string().min(1) }).meta({ id: 'RefreshRequest' });
// An explicit enum, so the document lists the two values the endpoint accepts.
export const logoutQuerySchema = z.object({
  allDevices: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export const tokenSchema = z.object({ token: z.string().min(1) }).meta({ id: 'TokenRequest' });
export const emailRequestSchema = z.object({ email: emailSchema }).meta({ id: 'EmailRequest' });

export const resetPasswordSchema = z
  .object({ token: z.string().min(1), password: passwordSchema })
  .meta({ id: 'ResetPasswordRequest' });

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: passwordSchema })
  .meta({ id: 'ChangePasswordRequest' });

export const tokenPairSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string(),
    tokenType: z.literal('bearer'),
    expiresIn: z.int().describe('Access token lifetime in seconds'),
  })
  .meta({ id: 'TokenPair' });
