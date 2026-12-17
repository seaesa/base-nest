import { letter } from '@/infra/mail/letter';
import type { EmailJob } from '@/infra/queue/queues';

/** Account emails. */
export function verifyEmail(to: string, name: string, link: string): EmailJob {
  return letter({
    to,
    subject: 'Confirm your email address',
    name,
    line: 'Confirm your address to finish signing up:',
    link,
  });
}

export function resetPasswordEmail(to: string, name: string, link: string): EmailJob {
  return letter({ to, subject: 'Reset your password', name, line: 'Choose a new password with this link:', link });
}
