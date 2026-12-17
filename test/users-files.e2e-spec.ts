import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signUp, startApp, type TestApp, tokenFrom } from './support/test-app';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('users', () => {
  it('shows and edits your own profile', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const me = await t.http().get('/api/v1/users/me').set('authorization', `Bearer ${ann.token}`).expect(200);
    expect(me.body).toMatchObject({ email: 'ann@example.com', role: 'member', permissions: ['tasks:write'] });
    expect(me.body).not.toHaveProperty('passwordHash');
    const edited = await t
      .http()
      .patch('/api/v1/users/me')
      .set('authorization', `Bearer ${ann.token}`)
      .send({ fullName: 'Ann B' });
    expect(edited.body.fullName).toBe('Ann B');
  });

  it('keeps the user list to admins', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const admin = await signUp(t, 'admin@example.com', { role: 'admin' });
    await t.http().get('/api/v1/users').set('authorization', `Bearer ${ann.token}`).expect(403);
    const list = await t
      .http()
      .get('/api/v1/users?access=active')
      .set('authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(list.body.total).toBe(2);
  });

  it('invites a user who sets a password from the email', async () => {
    const admin = await signUp(t, 'admin@example.com', { role: 'admin' });
    await t
      .http()
      .post('/api/v1/users')
      .set('authorization', `Bearer ${admin.token}`)
      .send({ email: 'new@example.com', fullName: 'New', role: 'manager' })
      .expect(201);
    const token = await tokenFrom(t, 'new@example.com');
    await t.http().post('/api/v1/auth/reset-password').send({ token, password: 'chosen-password' }).expect(204);
    await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'new@example.com', password: 'chosen-password' })
      .expect(200);
  });

  it('locks an account and ends its sessions, but not your own admin access', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const admin = await signUp(t, 'admin@example.com', { role: 'admin' });
    const auth = `Bearer ${admin.token}`;
    await t.http().patch(`/api/v1/users/${ann.id}`).set('authorization', auth).send({ isActive: false }).expect(200);
    await t.http().get('/api/v1/users/me').set('authorization', `Bearer ${ann.token}`).expect(401);
    const self = await t.http().patch(`/api/v1/users/${admin.id}`).set('authorization', auth).send({ role: 'member' });
    expect([self.status, self.body.code]).toEqual([403, 'own_access_required']);
  });

  it('filters the list by search, role and access, and 404s an unknown user', async () => {
    const admin = await signUp(t, 'admin@example.com', { role: 'admin' });
    const ann = await signUp(t, 'ann@example.com');
    const auth = `Bearer ${admin.token}`;
    await t.http().patch(`/api/v1/users/${ann.id}`).set('authorization', auth).send({ isActive: false }).expect(200);
    await t
      .http()
      .post('/api/v1/users')
      .set('authorization', auth)
      .send({ email: 'new@example.com', fullName: 'New', role: 'member' });
    const total = async (query: string) =>
      (await t.http().get(`/api/v1/users?${query}`).set('authorization', auth).expect(200)).body.total;
    expect(await total('q=ann')).toBe(1);
    expect(await total('role=admin')).toBe(1);
    expect(await total('access=locked')).toBe(1);
    expect(await total('access=invited')).toBe(1);
    const missing = '01000000-0000-7000-8000-000000000000';
    await t.http().patch(`/api/v1/users/${missing}`).set('authorization', auth).send({ fullName: 'X' }).expect(404);
  });

  it('sends a password email on request', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const admin = await signUp(t, 'admin@example.com', { role: 'admin' });
    await t
      .http()
      .post(`/api/v1/users/${ann.id}/password-email`)
      .set('authorization', `Bearer ${admin.token}`)
      .expect(204);
    await expect(tokenFrom(t, 'ann@example.com')).resolves.toBeTruthy();
  });
});

describe('files', () => {
  it('uploads and gives a signed download link to the owner only', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const bob = await signUp(t, 'bob@example.com');
    const uploaded = await t
      .http()
      .post('/api/v1/files')
      .set('authorization', `Bearer ${ann.token}`)
      .attach('file', Buffer.from('hello'), { filename: 'note.txt', contentType: 'text/plain' })
      .expect(201);
    expect(uploaded.body).toMatchObject({ name: 'note.txt', contentType: 'text/plain', size: 5 });
    const link = await t
      .http()
      .get(`/api/v1/files/${uploaded.body.id}/download`)
      .set('authorization', `Bearer ${ann.token}`)
      .expect(200);
    const body = await (await fetch(link.body.url)).text();
    expect(body).toBe('hello');
    await t
      .http()
      .get(`/api/v1/files/${uploaded.body.id}/download`)
      .set('authorization', `Bearer ${bob.token}`)
      .expect(404);
  });

  it('refuses a type outside the list and a file over the limit', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const upload = (data: Buffer, contentType: string) =>
      t
        .http()
        .post('/api/v1/files')
        .set('authorization', `Bearer ${ann.token}`)
        .attach('file', data, { filename: 'x', contentType });
    expect((await upload(Buffer.from('<p>'), 'text/html')).body.code).toBe('file_type_not_allowed');
    expect((await upload(Buffer.alloc(2048), 'text/plain')).body.code).toBe('file_too_large');
  });
});
