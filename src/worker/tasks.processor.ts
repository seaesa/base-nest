import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

import { QUEUE, TASK_JOB } from '@/infra/queue/queues';
import { TasksService } from '@/modules/tasks/tasks.service';

const EVERY_HOUR = '0 * * * *';

/** Scheduled task jobs. The scheduler is idempotent: every worker may register it. */
@Processor(QUEUE.tasks)
export class TasksProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    private readonly tasks: TasksService,
    @InjectQueue(QUEUE.tasks) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(TASK_JOB.remindDue, { pattern: EVERY_HOUR }, { name: TASK_JOB.remindDue });
  }

  async process(job: Job): Promise<number> {
    if (job.name !== TASK_JOB.remindDue) throw new Error(`Unknown job ${job.name}`);
    return this.tasks.remindDue();
  }
}
