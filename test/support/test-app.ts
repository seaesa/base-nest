import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import request from 'supertest';

import { AppModule } from '@/app.module';
import type { Role } from '@/generated/prisma/client';
import { setupHttp } from '@/http-setup';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { type EmailJob, QUEUE } from '@/infra/queue/queues';
import { RedisService } from '@/infra/redis/redis.service';

export const PASSWORD = 'correct-horse-battery';

export interface TestApp {
  app: NestExpressApplication;
  http: () => ReturnType<typeof request>;
  emails: () => Promise<EmailJob[]>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

/** The whole API over real HTTP against the compose services, as clients see it. */
export async function startApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  setupHttp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);
  const emailQueue = app.get<Queue<EmailJob>>(getQueueToken(QUEUE.email));
  return {
    app,
    http: () => request(app.getHttpServer()),
    emails: async () =>
      (await emailQueue.getJobs(['waiting', 'delayed', 'prioritized']))
        .toSorted((a, b) => a.timestamp - b.timestamp)
        .map((job) => job.data),
    reset: async () => {
      await prisma.$executeRawUnsafe('TRUNCATE users, tasks, stored_files CASCADE');
      await redis.flushdb();
    },
    close: () => app.close(),
  };
}

export interface Account {
  id: string;
  token: string;
  refreshToken: string;
}

/** Registers through the API, then sets the role and verified flag the test needs. */
export async function signUp(
  t: TestApp,
  email: string,
  { role = 'member', isVerified = true }: { role?: Role; isVerified?: boolean } = {},
): Promise<Account> {
  const registered = await t
    .http()
    .post('/api/v1/auth/register')
    .send({ email, fullName: email.split('@')[0], password: PASSWORD })
    .expect(201);
  const prisma = t.app.get(PrismaService);
  const user = await prisma.user.update({
    where: { email },
    data: { role, emailVerifiedAt: isVerified ? new Date() : null },
  });
  return { id: user.id, token: registered.body.accessToken, refreshToken: registered.body.refreshToken };
}

/** The last link-bearing email to `to`, with the token pulled from it. */
export async function tokenFrom(t: TestApp, to: string): Promise<string> {
  const mail = (await t.emails()).findLast((email) => email.to === to);
  const token = mail?.text.match(/token=([\w.-]+)/)?.[1];
  if (!token) throw new Error(`No token email to ${to}`);
  return token;
}
