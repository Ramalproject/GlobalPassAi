import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { env } from '../config/env';

export interface Mail { to: string; subject: string; text: string; html?: string; replyTo?: string }

/** Sends email, as plain text and, when given, HTML. With MAIL_PROVIDER=log nothing leaves the machine: the message is printed in the API terminal. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transport?: ReturnType<typeof createTransport>;

  async send(mail: Mail): Promise<void> {
    const e = env();
    if (e.MAIL_PROVIDER === 'log') {
      this.logger.log(`Email not sent (MAIL_PROVIDER=log)\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}`);
      return;
    }
    this.transport ??= createTransport({ host: e.SMTP_HOST!, port: e.SMTP_PORT, secure: e.SMTP_PORT === 465, auth: { user: e.SMTP_USER!, pass: e.SMTP_PASS! } });
    await this.transport.sendMail({ from: e.MAIL_FROM, ...mail });
  }
}
