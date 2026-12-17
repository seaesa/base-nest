import type { Locale } from '@/common/http/locale';
import { actionEmail, type ActionEmailCopy } from '@/infra/mail/action-email';
import type { EmailJob } from '@/infra/queue/queues';

/** Copy of the due-soon reminder, per locale. `{title}` is the task's title. */
const DUE_SOON: Record<Locale, ActionEmailCopy> = {
  en: {
    subject: 'Due soon: {title}',
    greeting: 'Hi,',
    intro: 'Your task “{title}” is due within a day.',
    action: 'Open the task',
    footer: 'You get this email once per due date.',
  },
  vi: {
    subject: 'Sắp đến hạn: {title}',
    greeting: 'Chào bạn,',
    intro: 'Công việc “{title}” sẽ đến hạn trong vòng một ngày.',
    action: 'Mở công việc',
    footer: 'Bạn nhận email này một lần cho mỗi hạn chót.',
  },
};

export function dueSoonEmail(to: { email: string; locale: Locale }, title: string, href: string): Promise<EmailJob> {
  const copy = DUE_SOON[to.locale];
  return actionEmail(to.email, {
    ...copy,
    subject: copy.subject.replace('{title}', title),
    intro: copy.intro.replace('{title}', title),
    locale: to.locale,
    href,
  });
}
