import { z } from 'zod';

import { filledText } from '@/common/http/filled-text';
import { pageQuerySchema, pageSchema } from '@/common/http/pagination';
import type { TaskStatus } from '@/generated/prisma/enums';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 10_000;

const TASK_STATUSES = ['todo', 'doing', 'done'] as const satisfies readonly TaskStatus[];
const taskStatusSchema = z.enum(TASK_STATUSES).meta({ id: 'TaskStatus' });

export const taskReadSchema = z
  .object({
    id: z.uuid(),
    ownerId: z.uuid(),
    title: z.string(),
    description: z.string(),
    status: taskStatusSchema,
    dueAt: z.date().nullable(),
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .meta({ id: 'TaskRead' });

const titleSchema = filledText().max(TITLE_MAX);
const descriptionSchema = z.string().max(DESCRIPTION_MAX);

export const taskCreateSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema.default(''),
    dueAt: z.iso.datetime({ offset: true }).optional(),
  })
  .meta({ id: 'TaskCreate' });
export type TaskCreate = z.output<typeof taskCreateSchema>;

/** PATCH: absent = unchanged; `null` clears `dueAt` only (the other fields cannot be empty). */
export const taskUpdateSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    status: taskStatusSchema.optional(),
    dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
  })
  .meta({ id: 'TaskUpdate' });
export type TaskUpdate = z.output<typeof taskUpdateSchema>;

export const taskFilterSchema = pageQuerySchema.extend({
  status: taskStatusSchema.optional(),
  q: filledText().optional(),
  ownerId: z.uuid().optional().describe('Someone else’s tasks; needs `tasks:read-all`'),
});
export type TaskFilter = z.output<typeof taskFilterSchema>;

export const taskPageSchema = pageSchema(taskReadSchema, 'TaskPage');
export const taskIdParamsSchema = z.object({ taskId: z.uuid() });
