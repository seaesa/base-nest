import type { EmailJob } from '@/infra/queue/queues';

/** One-link email in text and escaped HTML. shortcut: one locale, no template engine; add both when a client needs them. */
export function letter({
  to,
  subject,
  name,
  line,
  link,
}: {
  to: string;
  subject: string;
  name: string;
  line: string;
  link: string;
}): EmailJob {
  const text = `Hello ${name},\n\n${line}\n${link}\n\nIf this was not you, ignore this email.`;
  const html = `<p>Hello ${escapeHtml(name)},</p><p>${escapeHtml(line)}</p><p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p><p>If this was not you, ignore this email.</p>`;
  return { to, subject, text, html };
}

function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/gu, (char) => `&#${char.codePointAt(0)};`);
}
