import { Module } from '@nestjs/common';
import { CasesController, DocumentsController, FormsController, MessagesController } from './cases.controller';
import { CasesService } from './cases.service';
import { DocumentsService } from './documents.service';
import { FormsService } from './forms.service';
import { MessagesService } from './messages.service';
import { ReaderService } from './reader.service';
import { CasePaymentController, FeesController, PaymentWebhookController } from '../payments/payments.controller';
import { FeesService } from '../payments/fees.service';
import { PaymentsService } from '../payments/payments.service';
import { ChatController } from '../chat/chat.controller';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { ChatService } from '../chat/chat.service';
import { LocalStorageService, StorageService } from './storage.service';
import { ChecksService } from '../verification/checks.service';
import { CaseVerificationController, IssuerController, SharedReportController, VerificationController } from '../verification/verification.controller';
import { VerificationService } from '../verification/verification.service';

@Module({
  controllers: [CasesController, DocumentsController, FormsController, MessagesController, FeesController, CasePaymentController, PaymentWebhookController, ChatController, CaseVerificationController, VerificationController, IssuerController, SharedReportController, ProfileController],
  providers: [CasesService, ReaderService, ProfileService, ChecksService, VerificationService, DocumentsService, FormsService, MessagesService, FeesService, PaymentsService, ChatService, { provide: StorageService, useClass: LocalStorageService }],
})
export class CasesModule {}
