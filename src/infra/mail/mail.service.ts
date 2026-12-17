import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

import { AppConfig } from '@/config/app-config';
import type { EmailJob } from '@/infra/queue/queues';

/** Sends one email now. Request code never calls this directly: it enqueues an `email` job. */
@Injectable()
export class MailService {
  /** Test transport: messages land here instead of an SMTP server. */
  readonly outbox: EmailJob[] = [];
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | undefined;

  constructor(private readonly config: AppConfig) {
    const url = config.get('SMTP_URL');
    if (config.get('EMAIL_TRANSPORT') === 'smtp') {
      if (!url) throw new Error('SMTP_URL is required when EMAIL_TRANSPORT=smtp');
      this.transport = createTransport(url);
    }
  }

  async send(email: EmailJob): Promise<void> {
    switch (this.config.get('EMAIL_TRANSPORT')) {
      case 'outbox': {
        this.outbox.push(email);
        return;
      }
      case 'console': {
        this.logger.log(`email to ${email.to}: ${email.subject}\n${email.text}`);
        return;
      }
      case 'smtp': {
        await this.transport?.sendMail({ from: this.config.get('EMAIL_FROM'), ...email });
      }
    }
  }
}
