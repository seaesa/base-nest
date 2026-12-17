import { HttpStatus } from '@nestjs/common';

import { defineRoute } from '@/common/http/route';

import {
  taskCreateSchema,
  taskFilterSchema,
  taskIdParamsSchema,
  taskPageSchema,
  taskReadSchema,
  taskUpdateSchema,
} from './tasks.schemas';

const tag = 'tasks';
const permission = 'tasks:write';
const auth = 'verified';

const ONE_TASK = 'tasks/:taskId';

export const tasksRoutes = {
  list: defineRoute({
    method: 'GET',
    path: 'tasks',
    operationId: 'list_tasks',
    tag,
    auth,
    permission,
    summary: 'Your tasks, newest first (anyone’s with `tasks:read-all`)',
    query: taskFilterSchema,
    response: taskPageSchema,
  }),
  create: defineRoute({
    method: 'POST',
    path: 'tasks',
    operationId: 'create_task',
    tag,
    auth,
    permission,
    status: HttpStatus.CREATED,
    summary: 'Add a task',
    body: taskCreateSchema,
    response: taskReadSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: ONE_TASK,
    operationId: 'get_task',
    tag,
    auth,
    permission,
    summary: 'One task',
    params: taskIdParamsSchema,
    response: taskReadSchema,
  }),
  update: defineRoute({
    method: 'PATCH',
    path: ONE_TASK,
    operationId: 'update_task',
    tag,
    auth,
    permission,
    summary: 'Change a task (owner only)',
    params: taskIdParamsSchema,
    body: taskUpdateSchema,
    response: taskReadSchema,
  }),
  remove: defineRoute({
    method: 'DELETE',
    path: ONE_TASK,
    operationId: 'delete_task',
    tag,
    auth,
    permission,
    summary: 'Delete a task (owner only)',
    params: taskIdParamsSchema,
  }),
};
