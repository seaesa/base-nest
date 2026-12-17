import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startApp, type TestApp } from './support/test-app';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

describe('platform', () => {
  it('reports liveness and readiness', async () => {
    await t.http().get('/api/v1/health/live').expect(200);
    const ready = await t.http().get('/api/v1/health').expect(200);
    expect(ready.body).toEqual({ status: 'ok', database: 'ok', redis: 'ok' });
  });

  it('answers errors as problem details with a request id', async () => {
    const res = await t.http().get('/api/v1/tasks').set('x-request-id', 'req-1');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({
      status: 401,
      title: 'Unauthorized',
      instance: '/api/v1/tasks',
      requestId: 'req-1',
    });
  });

  it('answers an unknown route with 404 problem details', async () => {
    const res = await t.http().get('/api/v1/nowhere');
    expect([res.status, res.body.status]).toEqual([404, 404]);
  });

  it('answers a method a path does not take with 405 and Allow', async () => {
    const res = await t.http().put('/api/v1/health').expect(405);
    expect(res.headers.allow).toBe('GET, HEAD');
    expect(res.body).toMatchObject({ status: 405, instance: '/api/v1/health' });
  });

  it('serves the OpenAPI document and metrics', async () => {
    const doc = await t.http().get('/openapi.json').expect(200);
    expect(doc.body.paths['/api/v1/tasks']).toBeDefined();
    const metrics = await t.http().get('/metrics').expect(200);
    expect(metrics.text).toContain('http_request_duration_seconds');
  });
});
