import { defineRoute } from '@/common/http/route';

import {
  userAdminUpdateSchema,
  userFilterSchema,
  userIdParamsSchema,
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
};
