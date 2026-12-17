import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '@/infra/prisma/prisma.service';
import { TasksService } from '@/modules/tasks/tasks.service';

import { signUp, startApp, type TestApp } from './support/test-app';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

const API = '/api/v1/tasks';
const HOUR_MS = 3_600_000;

describe('tasks', () => {
  it('creates, reads, updates and deletes your own task', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const auth = `Bearer ${ann.token}`;
    const created = await t.http().post(API).set('authorization', auth).send({ title: 'Write docs' }).expect(201);
    expect(created.body).toMatchObject({ title: 'Write docs', status: 'todo', ownerId: ann.id, dueAt: null });
    const url = `${API}/${created.body.id}`;
    const patched = await t.http().patch(url).set('authorization', auth).send({ status: 'done' }).expect(200);
    expect(patched.body.status).toBe('done');
    await t.http().get(url).set('authorization', auth).expect(200);
    await t.http().delete(url).set('authorization', auth).expect(204);
    await t.http().get(url).set('authorization', auth).expect(404);
  });

  it('pages, filters and searches', async () => {
    const ann = await signUp(t, 'ann@example.com');
    for (const title of ['alpha', 'beta', 'gamma']) {
      await t.http().post(API).set('authorization', `Bearer ${ann.token}`).send({ title });
    }
    const page = await t.http().get(`${API}?pageSize=2&q=a`).set('authorization', `Bearer ${ann.token}`).expect(200);
    expect(page.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(page.body.items).toHaveLength(2);
    const none = await t.http().get(`${API}?status=done`).set('authorization', `Bearer ${ann.token}`);
    expect(none.body.total).toBe(0);
  });

  it('refuses null for a field that cannot be cleared', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const created = await t.http().post(API).set('authorization', `Bearer ${ann.token}`).send({ title: 'x' });
    const res = await t
      .http()
      .patch(`${API}/${created.body.id}`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ title: null });
    expect(res.status).toBe(422);
  });

  it("hides someone else's task like a missing one", async () => {
    const ann = await signUp(t, 'ann@example.com');
    const bob = await signUp(t, 'bob@example.com');
    const created = await t.http().post(API).set('authorization', `Bearer ${ann.token}`).send({ title: 'x' });
    await t.http().get(`${API}/${created.body.id}`).set('authorization', `Bearer ${bob.token}`).expect(404);
  });

  it('lets a manager read every task but not edit them', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const boss = await signUp(t, 'boss@example.com', { role: 'manager' });
    const created = await t.http().post(API).set('authorization', `Bearer ${ann.token}`).send({ title: 'x' });
    const all = await t.http().get(`${API}?ownerId=${ann.id}`).set('authorization', `Bearer ${boss.token}`);
    expect(all.body.total).toBe(1);
    await t
      .http()
      .patch(`${API}/${created.body.id}`)
      .set('authorization', `Bearer ${boss.token}`)
      .send({ title: 'y' })
      .expect(403);
  });

  it('needs a verified email', async () => {
    const ann = await signUp(t, 'ann@example.com', { isVerified: false });
    const res = await t.http().get(API).set('authorization', `Bearer ${ann.token}`);
    expect(res.body.code).toBe('email_not_verified');
  });

  it('emails one reminder for a task due soon', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const dueAt = new Date(Date.now() + HOUR_MS).toISOString();
    await t.http().post(API).set('authorization', `Bearer ${ann.token}`).send({ title: 'Ship', dueAt }).expect(201);
    const tasks = t.app.get(TasksService);
    await tasks.remindDue(new Date());
    await tasks.remindDue(new Date());
    const reminders = (await t.emails()).filter(
      (email) => email.to === 'ann@example.com' && email.text.includes('Ship'),
    );
    expect(reminders).toHaveLength(1);
    const task = await t.app.get(PrismaService).task.findFirstOrThrow();
    expect(task.remindedAt).not.toBeNull();
  });
});
