import { Test } from '@nestjs/testing';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MailService } from '@/infra/mail/mail.service';
import type { EmailJob } from '@/infra/queue/queues';
import { EmailProcessor } from '@/worker/email.processor';
import { TasksProcessor } from '@/worker/tasks.processor';
import { WorkerModule } from '@/worker/worker.module';

import { startApp, type TestApp } from './support/test-app';

const email: EmailJob = { to: 'ann@example.com', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' };
const jobOf = <T>(name: string, data: T) => ({ name, data }) as Job<T>;

describe('worker', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp();
    await t.reset();
  });
  afterAll(() => t.close());

  it('boots with its processors and registers the hourly reminder', async () => {
    const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    const app = worker.createNestApplication();
    await app.init();
    await expect(app.get(TasksProcessor).process(jobOf('remind-due', {}))).resolves.toBe(0);
    await expect(app.get(TasksProcessor).process(jobOf('other', {}))).rejects.toThrow('Unknown job');
    await app.get(EmailProcessor).process(jobOf('send', email));
    expect(app.get(MailService).outbox).toEqual([email]);
    await app.close();
  });
});
