import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';

import type { AuthUser } from '@/common/auth/auth-user';
import { permissionsFor } from '@/common/auth/permissions';
import { AppException } from '@/common/errors/app.exception';
import { pageWindow } from '@/common/http/pagination';
import { AppConfig } from '@/config/app-config';
import type { Prisma, Task } from '@/generated/prisma/client';
import { letter } from '@/infra/mail/letter';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { type EmailJob, QUEUE } from '@/infra/queue/queues';
import { UsersService } from '@/modules/users/users.service';

import type { TaskCreate, TaskFilter, TaskUpdate } from './tasks.schemas';

const MS_PER_HOUR = 3_600_000;
const REMIND_AHEAD_HOURS = 24;

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly config: AppConfig,
    @InjectQueue(QUEUE.email) private readonly emails: Queue<EmailJob>,
  ) {}

  async list(user: AuthUser, filter: TaskFilter): Promise<{ items: Task[]; total: number }> {
    const where: Prisma.TaskWhereInput = {
      ownerId: this.ownerScope(user, filter.ownerId),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.q ? { title: { contains: filter.q, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageWindow(filter) }),
      this.prisma.task.count({ where }),
    ]);
    return { items, total };
  }

  /** Someone else's task answers 404 like a missing one, unless the reader may read all. */
  async get(user: AuthUser, id: string): Promise<Task> {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task || (task.ownerId !== user.id && !canReadAll(user))) throw AppException.notFound('Task');
    return task;
  }

  create(user: AuthUser, input: TaskCreate): Promise<Task> {
    return this.prisma.task.create({
      data: { ownerId: user.id, title: input.title, description: input.description, dueAt: dateOrNull(input.dueAt) },
    });
  }

  async update(user: AuthUser, id: string, changes: TaskUpdate): Promise<Task> {
    await this.owned(user, id);
    const { dueAt, ...rest } = changes;
    // A new due date earns a new reminder.
    const due = dueAt === undefined ? {} : { dueAt: dateOrNull(dueAt), remindedAt: null };
    return this.prisma.task.update({ where: { id }, data: { ...rest, ...due } });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    await this.owned(user, id);
    await this.prisma.task.delete({ where: { id } });
  }

  /** Hourly job: one email per open task due within a day, never twice for the same due date. */
  async remindDue(now = new Date()): Promise<number> {
    const due = await this.prisma.task.findMany({
      where: {
        status: { not: 'done' },
        remindedAt: null,
        dueAt: { lte: new Date(now.getTime() + REMIND_AHEAD_HOURS * MS_PER_HOUR) },
      },
    });
    if (due.length === 0) return 0;
    await this.prisma.task.updateMany({ where: { id: { in: due.map((task) => task.id) } }, data: { remindedAt: now } });
    const addresses = await this.users.emails(due.map((task) => task.ownerId));
    const jobs = due.flatMap((task) => {
      const to = addresses.get(task.ownerId);
      if (!to) return [];
      const link = this.config.get('TASK_URL').replace('{id}', task.id);
      return [
        {
          name: 'send',
          data: letter({
            to,
            subject: `Due soon: ${task.title}`,
            name: to,
            line: `“${task.title}” is due soon.`,
            link,
          }),
        },
      ];
    });
    await this.emails.addBulk(jobs);
    this.logger.log(`reminded ${jobs.length} due tasks`);
    return jobs.length;
  }

  private async owned(user: AuthUser, id: string): Promise<Task> {
    const task = await this.get(user, id);
    if (task.ownerId !== user.id) throw AppException.forbidden('Only the owner can change a task');
    return task;
  }

  private ownerScope(user: AuthUser, ownerId: string | undefined): string | undefined {
    if (ownerId === undefined) return canReadAll(user) ? undefined : user.id;
    if (ownerId !== user.id && !canReadAll(user)) throw AppException.forbidden();
    return ownerId;
  }
}

function canReadAll(user: AuthUser): boolean {
  return permissionsFor(user.role).includes('tasks:read-all');
}

function dateOrNull(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}
