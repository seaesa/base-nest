import { HttpStatus } from '@nestjs/common';

import { defineRoute } from '@/common/http/route';
import { userCreateSchema, userIdParamsSchema, userInviteSchema, userReadSchema } from '@/modules/users/users.schemas';

import {
  changePasswordSchema,
  emailRequestSchema,
  loginSchema,
  logoutQuerySchema,
  refreshSchema,
  resetPasswordSchema,
  tokenPairSchema,
  tokenSchema,
} from './auth.schemas';

const tag = 'auth';

/** Account emails need tokens, so these two `users/*` routes live with auth: no module cycle. */
const MANAGE_USERS = 'users:manage';

export const authRoutes = {
  register: defineRoute({
    method: 'POST',
    path: 'auth/register',
    operationId: 'register',
    tag,
    auth: false,
    status: HttpStatus.CREATED,
    summary: 'Open an account; a verification email follows',
    body: userCreateSchema,
    response: tokenPairSchema,
  }),
  login: defineRoute({
    method: 'POST',
    path: 'auth/login',
    operationId: 'login',
    tag,
    auth: false,
    summary: 'Sign in with email and password',
    body: loginSchema,
    response: tokenPairSchema,
  }),
  refresh: defineRoute({
    method: 'POST',
    path: 'auth/refresh',
    operationId: 'refresh_token',
    tag,
    auth: false,
    summary: 'Trade a refresh token for a new pair (the old one stops working)',
    body: refreshSchema,
    response: tokenPairSchema,
  }),
  logout: defineRoute({
    method: 'POST',
    path: 'auth/logout',
    operationId: 'logout',
    tag,
    auth: false,
    summary: 'End this session, or every session with `allDevices=true`',
    query: logoutQuerySchema,
    body: refreshSchema,
  }),
  verifyEmail: defineRoute({
    method: 'POST',
    path: 'auth/verify-email',
    operationId: 'verify_email',
    tag,
    auth: false,
    summary: 'Confirm an address with the emailed token',
    body: tokenSchema,
  }),
  resendVerification: defineRoute({
    method: 'POST',
    path: 'auth/resend-verification',
    operationId: 'resend_verification',
    tag,
    auth: false,
    summary: 'Send the verification email again (silent for unknown addresses)',
    body: emailRequestSchema,
  }),
  forgotPassword: defineRoute({
    method: 'POST',
    path: 'auth/forgot-password',
    operationId: 'forgot_password',
    tag,
    auth: false,
    summary: 'Email a reset link (silent for unknown addresses)',
    body: emailRequestSchema,
  }),
  resetPassword: defineRoute({
    method: 'POST',
    path: 'auth/reset-password',
    operationId: 'reset_password',
    tag,
    auth: false,
    summary: 'Set a new password with the emailed token; every session ends',
    body: resetPasswordSchema,
  }),
  changePassword: defineRoute({
    method: 'POST',
    path: 'auth/change-password',
    operationId: 'change_password',
    tag,
    auth: 'signed-in',
    summary: 'Change your password; every session ends',
    body: changePasswordSchema,
  }),
  invite: defineRoute({
    method: 'POST',
    path: 'users',
    operationId: 'invite_user',
    tag: 'users',
    summary: 'Open an account and email a set-password link',
    status: HttpStatus.CREATED,
    permission: MANAGE_USERS,
    body: userInviteSchema,
    response: userReadSchema,
  }),
  passwordEmail: defineRoute({
    method: 'POST',
    path: 'users/:userId/password-email',
    operationId: 'send_user_password_email',
    tag: 'users',
    summary: 'Email the person a set-password link',
    permission: MANAGE_USERS,
    params: userIdParamsSchema,
  }),
};
