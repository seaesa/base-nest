import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AppModule } from '@/app.module';
import { mountedRoutes } from '@/common/http/openapi';

import { type Account, signUp, startApp, type TestApp } from './support/test-app';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

const API = '/api/v1';
const REFUSED = new Set([403, 404]);

/** How to make a record of each kind for its owner. A new `:param` with no entry fails the test. */
const FIXTURES: Record<string, (owner: Account) => Promise<string>> = {
  taskId: async (owner) =>
    (await t.http().post(`${API}/tasks`).set('authorization', `Bearer ${owner.token}`).send({ title: 'Mine' })).body.id,
  fileId: async (owner) =>
    (
      await t
        .http()
        .post(`${API}/files`)
        .set('authorization', `Bearer ${owner.token}`)
        .attach('file', Buffer.from('mine'), { filename: 'mine.txt', contentType: 'text/plain' })
    ).body.id,
  userId: async (owner) => owner.id,
};

describe('record access', () => {
  it('refuses every route that names a record to anyone but its owner', async () => {
    const owner = await signUp(t, 'owner@example.com');
    const other = await signUp(t, 'other@example.com');
    const routes = mountedRoutes(AppModule).filter((route) => route.path.includes(':'));
    const leaks: string[] = [];
    for (const route of routes) {
      let path = route.path;
      for (const [, name = ''] of route.path.matchAll(/:(\w+)/g)) {
        const make = FIXTURES[name];
        if (!make) throw new Error(`Add a fixture for :${name} (${route.operationId}) to FIXTURES`);
        path = path.replace(`:${name}`, await make(owner));
      }
      const call = t.http()[route.method.toLowerCase() as 'get'](`${API}/${path}`);
      const response = await call.set('authorization', `Bearer ${other.token}`).send({});
      if (!REFUSED.has(response.status)) leaks.push(`${route.operationId}: ${response.status}`);
    }
    expect(routes.length).toBeGreaterThan(0);
    expect(leaks).toEqual([]);
  });
});
