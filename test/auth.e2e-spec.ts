import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '@/infra/prisma/prisma.service';

import { PASSWORD, signUp, startApp, type TestApp, tokenFrom } from './support/test-app';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

const API = '/api/v1/auth';

describe('auth', () => {
  it('registers, sends a verification link, and verifies once', async () => {
    const res = await t
      .http()
      .post(`${API}/register`)
      .send({ email: 'Ann@Example.com', fullName: 'Ann', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ tokenType: 'bearer', expiresIn: 900 });
    const token = await tokenFrom(t, 'ann@example.com');
    await t.http().post(`${API}/verify-email`).send({ token }).expect(204);
    const again = await t.http().post(`${API}/verify-email`).send({ token });
    expect(again.body.code).toBe('invalid_token');
  });

  it("writes the verification email in the client's language, with the name escaped", async () => {
    await t
      .http()
      .post(`${API}/register`)
      .set('Accept-Language', 'vi-VN,vi;q=0.9,en;q=0.5')
      .send({ email: 'an@example.com', fullName: '<b>An</b>', password: PASSWORD })
      .expect(201);
    const mail = (await t.emails()).findLast((email) => email.to === 'an@example.com');
    expect(mail?.subject).toBe('Xác nhận địa chỉ email');
    expect(mail?.html).toContain('lang="vi"');
    expect(mail?.html).not.toContain('<b>An</b>');
    expect(mail?.text).toContain('<b>An</b>');
  });

  it('refuses a taken email on the field', async () => {
    await signUp(t, 'ann@example.com');
    const res = await t
      .http()
      .post(`${API}/register`)
      .send({ email: 'ann@example.com', fullName: 'A', password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'email_taken', errors: [{ field: 'email' }] });
  });

  it('logs in, and answers a wrong password like an unknown email', async () => {
    await signUp(t, 'ann@example.com');
    await t.http().post(`${API}/login`).send({ email: 'ann@example.com', password: PASSWORD }).expect(200);
    const wrong = await t.http().post(`${API}/login`).send({ email: 'ann@example.com', password: 'wrong-password' });
    const unknown = await t
      .http()
      .post(`${API}/login`)
      .send({ email: 'nobody@example.com', password: 'wrong-password' });
    expect([wrong.status, wrong.body.code]).toEqual([401, 'invalid_credentials']);
    expect([unknown.status, unknown.body.code]).toEqual([401, 'invalid_credentials']);
  });

  it('limits login attempts per account', async () => {
    await signUp(t, 'ann@example.com');
    const attempt = () => t.http().post(`${API}/login`).send({ email: 'ann@example.com', password: 'wrong-password' });
    for (let i = 0; i < 5; i += 1) await attempt();
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const first = await t.http().post(`${API}/refresh`).send({ refreshToken: ann.refreshToken }).expect(200);
    const reused = await t.http().post(`${API}/refresh`).send({ refreshToken: ann.refreshToken });
    expect(reused.status).toBe(401);
    const next = await t.http().post(`${API}/refresh`).send({ refreshToken: first.body.refreshToken });
    expect(next.status).toBe(401);
  });

  it('logs out every device, and ignores an unknown token', async () => {
    const ann = await signUp(t, 'ann@example.com');
    await t
      .http()
      .post(`${API}/logout?allDevices=true`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ refreshToken: ann.refreshToken })
      .expect(204);
    await t.http().post(`${API}/refresh`).send({ refreshToken: ann.refreshToken }).expect(401);
    await t
      .http()
      .post(`${API}/logout`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ refreshToken: 'nonsense' })
      .expect(204);
  });

  it('refuses an emailed link after the account is locked', async () => {
    const ann = await signUp(t, 'ann@example.com');
    await t.http().post(`${API}/forgot-password`).send({ email: 'ann@example.com' }).expect(204);
    const token = await tokenFrom(t, 'ann@example.com');
    await t.app.get(PrismaService).user.update({ where: { id: ann.id }, data: { isActive: false } });
    await t.http().post(`${API}/reset-password`).send({ token, password: 'brand-new-password' }).expect(401);
  });

  it('logs out one device', async () => {
    const ann = await signUp(t, 'ann@example.com');
    await t
      .http()
      .post(`${API}/logout`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ refreshToken: ann.refreshToken })
      .expect(204);
    await t.http().post(`${API}/refresh`).send({ refreshToken: ann.refreshToken }).expect(401);
  });

  it('resets a password through the emailed link and signs every device out', async () => {
    const ann = await signUp(t, 'ann@example.com');
    await t.http().post(`${API}/forgot-password`).send({ email: 'nobody@example.com' }).expect(204);
    await t.http().post(`${API}/forgot-password`).send({ email: 'ann@example.com' }).expect(204);
    const token = await tokenFrom(t, 'ann@example.com');
    await t.http().post(`${API}/reset-password`).send({ token, password: 'brand-new-password' }).expect(204);
    await t.http().get('/api/v1/users/me').set('authorization', `Bearer ${ann.token}`).expect(401);
    await t.http().post(`${API}/login`).send({ email: 'ann@example.com', password: 'brand-new-password' }).expect(200);
  });

  it('changes a password only with the current one', async () => {
    const ann = await signUp(t, 'ann@example.com');
    const wrong = await t
      .http()
      .post(`${API}/change-password`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ currentPassword: 'not-the-password', newPassword: 'another-password' });
    expect(wrong.body.errors).toEqual([expect.objectContaining({ field: 'currentPassword' })]);
    await t
      .http()
      .post(`${API}/change-password`)
      .set('authorization', `Bearer ${ann.token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'another-password' })
      .expect(204);
  });

  it('resends a verification link only to unverified accounts', async () => {
    await signUp(t, 'ann@example.com', { isVerified: false });
    const before = (await t.emails()).length;
    await t.http().post(`${API}/resend-verification`).send({ email: 'ann@example.com' }).expect(204);
    expect(await t.emails()).toHaveLength(before + 1);
  });
});
