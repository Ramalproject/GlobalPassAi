import { Global, Module } from '@nestjs/common';
import { MailService } from '../verification/mail.service';
import { NotifyService } from './notify.service';

/** Email for the whole API: the transport and the service that knows which template each event sends. */
@Global()
@Module({ providers: [MailService, NotifyService], exports: [MailService, NotifyService] })
export class MailModule {}
