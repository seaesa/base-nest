import { describe, expect, it, vi } from 'vitest';

import type { AppConfig } from '@/config/app-config';
import type { Env } from '@/config/env';

import { MailService } from './mail.service';

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail }) }));

const configOf = (values: Partial<Env>) => ({ get: (key: keyof Env) => values[key] }) as unknown as AppConfig;
const email = { to: 'a@example.com', subject: 'S', text: 'T', html: '<p>T</p>' };

describe('MailService', () => {
  it('sends through SMTP from the configured address', async () => {
    const mail = new MailService(
      configOf({ EMAIL_TRANSPORT: 'smtp', SMTP_URL: 'smtp://mail', EMAIL_FROM: 'no-reply@example.com' }),
    );
    await mail.send(email);
    expect(sendMail).toHaveBeenCalledWith({ from: 'no-reply@example.com', ...email });
  });

  it('refuses SMTP without a server', () => {
    expect(() => new MailService(configOf({ EMAIL_TRANSPORT: 'smtp' }))).toThrow('SMTP_URL');
  });

  it('logs instead of sending on the console transport', async () => {
    const mail = new MailService(configOf({ EMAIL_TRANSPORT: 'console' }));
    await mail.send(email);
    expect(mail.outbox).toEqual([]);
  });
});
