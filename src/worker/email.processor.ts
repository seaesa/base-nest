import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';

import { MailService } from '@/infra/mail/mail.service';
import { type EmailJob, QUEUE } from '@/infra/queue/queues';

/** Sends queued emails; BullMQ retries with backoff when the SMTP server refuses. */
@Processor(QUEUE.email)
export class EmailProcessor extends WorkerHost {
  constructor(private readonly mail: MailService) {
    super();
  }

  async process(job: Job<EmailJob>): Promise<void> {
    await this.mail.send(job.data);
  }
}
