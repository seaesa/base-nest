import { HttpStatus } from '@nestjs/common';

import { defineRoute } from '@/common/http/route';

import {
  userAdminUpdateSchema,
  userFilterSchema,
  userIdParamsSchema,
  userInviteSchema,
  userPageSchema,
  userReadSchema,
  userUpdateSchema,
} from './users.schemas';

const tag = 'users';

const MANAGE = 'users:manage';

export const usersRoutes = {
  list: defineRoute({
    method: 'GET',
    path: 'users',
    operationId: 'list_users',
    tag,
    summary: 'List accounts',
    permission: 'users:read',
    query: userFilterSchema,
    response: userPageSchema,
  }),
  invite: defineRoute({
    method: 'POST',
    path: 'users',
    operationId: 'invite_user',
    tag,
    summary: 'Open an account and email a set-password link',
    status: HttpStatus.CREATED,
    permission: MANAGE,
    body: userInviteSchema,
    response: userReadSchema,
  }),
  me: defineRoute({
    method: 'GET',
    path: 'users/me',
    operationId: 'get_me',
    tag,
    summary: 'The signed-in account',
    response: userReadSchema,
  }),
  updateMe: defineRoute({
    method: 'PATCH',
    path: 'users/me',
    operationId: 'update_me',
    tag,
    summary: 'Edit your own profile',
    body: userUpdateSchema,
    response: userReadSchema,
  }),
  administer: defineRoute({
    method: 'PATCH',
    path: 'users/:userId',
    operationId: 'administer_user',
    tag,
    summary: 'Change an account: name, role, locked or not',
    permission: MANAGE,
    params: userIdParamsSchema,
    body: userAdminUpdateSchema,
    response: userReadSchema,
  }),
  passwordEmail: defineRoute({
    method: 'POST',
    path: 'users/:userId/password-email',
    operationId: 'send_user_password_email',
    tag,
    summary: 'Email the person a set-password link',
    permission: MANAGE,
    params: userIdParamsSchema,
  }),
};
