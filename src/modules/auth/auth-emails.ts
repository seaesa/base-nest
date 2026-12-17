import type { Locale } from '@/common/http/locale';
import { actionEmail, type ActionEmailCopy } from '@/infra/mail/action-email';
import type { EmailJob } from '@/infra/queue/queues';

/** Copy of the account emails, per locale. `{name}` is the recipient's name. */
const VERIFY: Record<Locale, ActionEmailCopy> = {
  en: {
    subject: 'Confirm your email address',
    greeting: 'Hello {name},',
    intro: 'Confirm your address to finish signing up.',
    action: 'Confirm email',
    footer: 'If this was not you, ignore this email.',
  },
  vi: {
    subject: 'Xác nhận địa chỉ email',
    greeting: 'Chào {name},',
    intro: 'Xác nhận địa chỉ email để hoàn tất đăng ký.',
    action: 'Xác nhận email',
    footer: 'Nếu không phải bạn, hãy bỏ qua email này.',
  },
};

const RESET: Record<Locale, ActionEmailCopy> = {
  en: {
    subject: 'Reset your password',
    greeting: 'Hello {name},',
    intro: 'Choose a new password with the button below.',
    action: 'Choose a new password',
    footer: 'If this was not you, ignore this email.',
  },
  vi: {
    subject: 'Đặt lại mật khẩu',
    greeting: 'Chào {name},',
    intro: 'Chọn mật khẩu mới bằng nút bên dưới.',
    action: 'Chọn mật khẩu mới',
    footer: 'Nếu không phải bạn, hãy bỏ qua email này.',
  },
};

interface Recipient {
  email: string;
  fullName: string;
  locale: Locale;
}

const send = (copy: ActionEmailCopy, to: Recipient, href: string): Promise<EmailJob> =>
  actionEmail(to.email, { ...copy, greeting: copy.greeting.replace('{name}', to.fullName), locale: to.locale, href });

export const verifyEmail = (to: Recipient, href: string): Promise<EmailJob> => send(VERIFY[to.locale], to, href);

export const resetPasswordEmail = (to: Recipient, href: string): Promise<EmailJob> => send(RESET[to.locale], to, href);
