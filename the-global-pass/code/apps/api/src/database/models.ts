import type { CaseStatus, CountryId, Currency, Role, Scope } from '@firmli/visa-core';
import { BelongsTo, Column, DataType, Default, ForeignKey, Model, PrimaryKey, Table } from 'sequelize-typescript';

const id = () => DataType.CHAR(36);

/** Base for every table: UUID primary key, snake_case columns, created_at / updated_at. */
abstract class Base<T extends object = any> extends Model<T, Partial<T>> {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(id()) declare id: string;
  declare createdAt: Date;
  declare updatedAt: Date;
}

@Table({ tableName: 'tenants', underscored: true })
export class Tenant extends Base {
  @Column(DataType.STRING(160)) declare name: string;
  @Column(DataType.STRING(63)) declare slug: string;
  @Default('active') @Column(DataType.ENUM('active', 'suspended')) declare status: 'active' | 'suspended';
}

@Table({ tableName: 'users', underscored: true })
export class User extends Base {
  @ForeignKey(() => Tenant) @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(254)) declare email: string;
  @Column(DataType.STRING(160)) declare name: string;
  @Column(DataType.STRING(32)) declare phone: string | null;
  /** ISO 3166-1 alpha-2 code. */
  @Column(DataType.CHAR(2)) declare nationality: string | null;
  /** Company name of an agent. */
  @Column(DataType.STRING(160)) declare company: string | null;
  /** For a student: the agent who added them. Null for a student who registered directly. */
  @Column(id()) declare agentId: string | null;
  @Column(DataType.ENUM('superadmin', 'admin', 'lawyer', 'client', 'agent')) declare role: Role;
  @Column(DataType.STRING(255)) declare passwordHash: string | null;
  @Column(DataType.STRING(255)) declare ssoSubject: string | null;
  @Default('active') @Column(DataType.ENUM('active', 'disabled')) declare status: 'active' | 'disabled';
  @Default(0) @Column(DataType.INTEGER) declare failedLogins: number;
  @Column(DataType.DATE(3)) declare lockedUntil: Date | null;
  @Column(DataType.DATE(3)) declare lastLoginAt: Date | null;
  @BelongsTo(() => Tenant) declare tenant?: Tenant;
}

@Table({ tableName: 'lawyers', underscored: true })
export class Lawyer extends Base {
  @Column(id()) declare tenantId: string;
  @ForeignKey(() => User) @Column(id()) declare userId: string;
  @Column(DataType.CHAR(2)) declare countryId: CountryId;
  @Column(DataType.TINYINT) declare roleIndex: number;
  @Column(DataType.STRING(64)) declare licenceNumber: string | null;
  @Column(DataType.JSON) declare practiceAreas: string[];
  @Default(true) @Column(DataType.BOOLEAN) declare active: boolean;
  @BelongsTo(() => User) declare user?: User;
}

@Table({ tableName: 'cases', underscored: true })
export class Case extends Base {
  @Column(id()) declare tenantId: string;
  @ForeignKey(() => User) @Column(id()) declare clientId: string;
  @Column(DataType.STRING(64)) declare serviceId: string;
  @Column(DataType.CHAR(2)) declare countryId: CountryId;
  @Default('draft') @Column(DataType.ENUM('draft', 'in_review', 'changes_requested', 'filed')) declare status: CaseStatus;
  @ForeignKey(() => Lawyer) @Column(id()) declare lawyerId: string | null;
  @Default([]) @Column(DataType.JSON) declare savedForms: string[];
  @Default([]) @Column(DataType.JSON) declare skippedForms: string[];
  @Column(DataType.STRING(128)) declare externalRef: string | null;
  @Column(DataType.DATE(3)) declare submittedAt: Date | null;
  @Column(DataType.DATE(3)) declare filedAt: Date | null;
  @BelongsTo(() => User) declare client?: User;
  @BelongsTo(() => Lawyer) declare lawyer?: Lawyer;
}

@Table({ tableName: 'client_documents', underscored: true })
export class ClientDocument extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare clientId: string;
  @Column(DataType.STRING(64)) declare docKey: string;
  @Column(DataType.STRING(255)) declare fileName: string;
  @Column(DataType.STRING(100)) declare mime: string;
  @Column(DataType.INTEGER.UNSIGNED) declare size: number;
  @Column(DataType.CHAR(64)) declare sha256: string;
  @Column(DataType.STRING(255)) declare storageKey: string;
  @Column(id()) declare uploadedBy: string | null;
  /** none: not read. reading: in progress. done: values are in readValues. failed: the reader could not read the file. */
  @Default('none') @Column(DataType.STRING(16)) declare readStatus: 'none' | 'reading' | 'done' | 'failed';
  @Column(DataType.JSON) declare readValues: Record<string, string> | null;
  @Column(DataType.DATE(3)) declare readAt: Date | null;
  @Column(DataType.STRING(255)) declare readNote: string | null;
}

@Table({ tableName: 'answers', underscored: true })
export class AnswerRow extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare clientId: string;
  @Column(DataType.STRING(160)) declare answerKey: string;
  @Column(DataType.TEXT) declare value: string;
  @Default(false) @Column(DataType.BOOLEAN) declare confirmed: boolean;
  @Column(DataType.STRING(64)) declare source: string | null;
}

@Table({ tableName: 'consents', underscored: true })
export class Consent extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare caseId: string;
  @Column(DataType.STRING(160)) declare signedName: string;
  @Column(DataType.JSON) declare terms: string[];
  @Column(id()) declare lawyerId: string | null;
  @Column(DataType.STRING(45)) declare ip: string | null;
}

@Table({ tableName: 'case_events', underscored: true })
export class CaseEvent extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare caseId: string;
  @Column(DataType.STRING(32)) declare eventKey: string;
  @Column(DataType.STRING(500)) declare text: string;
  @Column(DataType.STRING(16)) declare actorKind: string;
  @Column(id()) declare actorId: string | null;
}

@Table({ tableName: 'case_requests', underscored: true })
export class CaseRequest extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare caseId: string;
  @Column(DataType.ENUM('question', 'consent')) declare kind: 'question' | 'consent';
  @Column(DataType.ENUM('lawyer', 'client')) declare fromSide: 'lawyer' | 'client';
  @Column(id()) declare authorId: string | null;
  @Column(DataType.STRING(160)) declare authorName: string;
  @Column(DataType.STRING(200)) declare title: string | null;
  @Column(DataType.TEXT) declare text: string;
  @Default('open') @Column(DataType.ENUM('open', 'answered', 'given', 'declined')) declare status: 'open' | 'answered' | 'given' | 'declined';
  @Column(DataType.TEXT) declare reply: string | null;
  @Column(DataType.STRING(160)) declare signedName: string | null;
  @Column(DataType.DATE(3)) declare repliedAt: Date | null;
  @Column(DataType.DATE(3)) declare requestSeenAt: Date | null;
  @Column(DataType.DATE(3)) declare replySeenAt: Date | null;
}

@Table({ tableName: 'api_keys', underscored: true })
export class ApiKey extends Base {
  @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(120)) declare name: string;
  @Column(DataType.STRING(16)) declare prefix: string;
  @Column(DataType.CHAR(64)) declare keyHash: string;
  @Column(DataType.JSON) declare scopes: Scope[];
  @Column(id()) declare createdBy: string | null;
  @Column(DataType.DATE(3)) declare expiresAt: Date | null;
  @Column(DataType.DATE(3)) declare revokedAt: Date | null;
  @Column(DataType.DATE(3)) declare lastUsedAt: Date | null;
}

@Table({ tableName: 'oauth_clients', underscored: true })
export class OAuthClient extends Base {
  @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(120)) declare name: string;
  @Column(DataType.STRING(48)) declare clientId: string;
  @Column(DataType.CHAR(64)) declare secretHash: string;
  @Column(DataType.JSON) declare scopes: Scope[];
  @Column(id()) declare createdBy: string | null;
  @Column(DataType.DATE(3)) declare revokedAt: Date | null;
  @Column(DataType.DATE(3)) declare lastUsedAt: Date | null;
}

@Table({ tableName: 'refresh_tokens', underscored: true })
export class RefreshToken extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare userId: string;
  @Column(DataType.CHAR(64)) declare tokenHash: string;
  @Column(id()) declare familyId: string;
  @Column(DataType.DATE(3)) declare expiresAt: Date;
  @Column(DataType.DATE(3)) declare revokedAt: Date | null;
  @Column(DataType.STRING(255)) declare userAgent: string | null;
}

@Table({ tableName: 'sso_connections', underscored: true })
export class SsoConnection extends Base {
  @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(255)) declare issuer: string;
  @Column(DataType.STRING(255)) declare clientId: string;
  @Column(DataType.TEXT) declare clientSecretEnc: string;
  @Column(DataType.JSON) declare allowedDomains: string[];
  @Default('client') @Column(DataType.ENUM('admin', 'lawyer', 'client')) declare defaultRole: 'admin' | 'lawyer' | 'client';
  @Default(true) @Column(DataType.BOOLEAN) declare enabled: boolean;
}

@Table({ tableName: 'audit_logs', underscored: true })
export class AuditLog extends Base {
  @Column(id()) declare tenantId: string | null;
  @Column(DataType.STRING(16)) declare actorKind: string;
  @Column(id()) declare actorId: string | null;
  @Column(DataType.STRING(64)) declare action: string;
  @Column(DataType.STRING(48)) declare entity: string | null;
  @Column(DataType.STRING(64)) declare entityId: string | null;
  @Column(DataType.STRING(45)) declare ip: string | null;
  @Column(DataType.JSON) declare meta: Record<string, unknown> | null;
}

/** An agency's own fees for one service. Amounts are in minor units (cents). */
@Table({ tableName: 'service_fees', underscored: true })
export class ServiceFee extends Base {
  @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(64)) declare serviceId: string;
  @Column(DataType.CHAR(3)) declare currency: Currency;
  @Default(0) @Column(DataType.INTEGER) declare governmentMinor: number;
  @Default(0) @Column(DataType.INTEGER) declare processingMinor: number;
  /** Processing fee for applications that came through an agent. Null: the same as processingMinor. */
  @Column(DataType.INTEGER) declare agentProcessingMinor: number | null;
}

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired';
export type PaymentProviderName = 'mock' | 'stripe' | 'razorpay' | 'manual';

/** One attempt to pay the fees of a case. The amounts are fixed when the attempt starts. */
@Table({ tableName: 'payments', underscored: true })
export class Payment extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare caseId: string;
  @Column(id()) declare clientId: string;
  @Column(DataType.STRING(16)) declare provider: PaymentProviderName;
  @Column(DataType.STRING(128)) declare providerRef: string | null;
  @Column(DataType.CHAR(3)) declare currency: Currency;
  @Column(DataType.INTEGER) declare governmentMinor: number;
  @Column(DataType.INTEGER) declare processingMinor: number;
  @Column(DataType.INTEGER) declare amountMinor: number;
  @Default('pending') @Column(DataType.ENUM('pending', 'paid', 'failed', 'expired')) declare status: PaymentStatus;
  @Column(DataType.STRING(200)) declare note: string | null;
  @Column(DataType.DATE(3)) declare paidAt: Date | null;
}

export type ConversationStatus = 'assistant' | 'waiting' | 'answered' | 'closed';

/** One conversation of a client: first with the portal assistant, then, if handed over, with our team. */
@Table({ tableName: 'conversations', underscored: true })
export class Conversation extends Base {
  @Column(id()) declare tenantId: string;
  @ForeignKey(() => User) @Column(id()) declare clientId: string;
  @Default('assistant') @Column(DataType.ENUM('assistant', 'waiting', 'answered', 'closed')) declare status: ConversationStatus;
  /** The service the conversation was last about. */
  @Column(DataType.STRING(64)) declare serviceId: string | null;
  @Default(0) @Column(DataType.INTEGER) declare clientUnread: number;
  @Column(DataType.DATE(3)) declare lastMessageAt: Date;
  @BelongsTo(() => User) declare client?: User;
}

@Table({ tableName: 'chat_messages', underscored: true })
export class ChatMessage extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare conversationId: string;
  @Column(DataType.ENUM('client', 'assistant', 'team')) declare sender: 'client' | 'assistant' | 'team';
  @Column(id()) declare authorId: string | null;
  @Column(DataType.TEXT) declare text: string;
  /** Links and suggested replies that go with an assistant message. */
  @Column(DataType.JSON) declare meta: { links?: { label: string; href: string }[]; chips?: string[] } | null;
}

@Table({ tableName: 'document_checks', underscored: true })
export class DocumentCheck extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare clientId: string;
  @Column(DataType.STRING(64)) declare docKey: string;
  /** The file this verdict is about. A different file under the same document needs a new check. */
  @Column(DataType.CHAR(64)) declare sha256: string;
  @Column(DataType.STRING(16)) declare result: 'verified' | 'rejected';
  @Column(DataType.STRING(32)) declare method: string;
  @Column(DataType.STRING(255)) declare reference: string | null;
  @Column(DataType.STRING(500)) declare note: string | null;
  @Column(id()) declare checkedBy: string | null;
  @Column(DataType.STRING(160)) declare checkedByName: string;
  /** A file that backs the verdict: the bank's reply, a screenshot of the official check. */
  @Column(DataType.STRING(255)) declare evidenceKey: string | null;
  @Column(DataType.STRING(255)) declare evidenceName: string | null;
  @Column(DataType.STRING(100)) declare evidenceMime: string | null;
  @Column(DataType.INTEGER.UNSIGNED) declare evidenceSize: number | null;
}

@Table({ tableName: 'verification_shares', underscored: true })
export class VerificationShare extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare caseId: string;
  /** The secret in the QR code. Kept readable so the code can be shown and printed again; revoke it to end access. */
  @Column(DataType.CHAR(43)) declare token: string;
  /** Whether the person who scans may open the documents and the evidence, or only read the report. */
  @Default(false) @Column(DataType.BOOLEAN) declare includeFiles: boolean;
  @Column(DataType.DATE(3)) declare expiresAt: Date;
  @Column(DataType.DATE(3)) declare revokedAt: Date | null;
  @Default(0) @Column(DataType.INTEGER.UNSIGNED) declare views: number;
  @Column(DataType.DATE(3)) declare lastViewedAt: Date | null;
  @Column(id()) declare createdBy: string | null;
}

@Table({ tableName: 'issuers', underscored: true })
export class Issuer extends Base {
  @Column(id()) declare tenantId: string;
  @Column(DataType.STRING(16)) declare kind: string;
  @Column(DataType.STRING(160)) declare name: string;
  @Column(DataType.STRING(254)) declare email: string;
  @Column(id()) declare createdBy: string | null;
}

@Table({ tableName: 'verification_requests', underscored: true })
export class VerificationRequest extends Base {
  @Column(id()) declare tenantId: string;
  @Column(id()) declare clientId: string;
  @Column(id()) declare caseId: string;
  @Column(DataType.STRING(64)) declare docKey: string;
  @Column(DataType.CHAR(64)) declare sha256: string;
  @Column(DataType.STRING(16)) declare issuerKind: string;
  @Column(DataType.STRING(160)) declare issuerName: string;
  @Column(DataType.STRING(254)) declare issuerEmail: string;
  @Column(DataType.STRING(120)) declare reference: string | null;
  /** The address is in the portal's own issuer directory, so the request was sent without waiting for staff. */
  @Default(false) @Column(DataType.BOOLEAN) declare trusted: boolean;
  /** draft: waiting for staff to confirm the address. sent: emailed. confirmed / denied: the issuer answered. cancelled: withdrawn. */
  @Default('draft') @Column(DataType.STRING(16)) declare status: 'draft' | 'sent' | 'confirmed' | 'denied' | 'cancelled';
  /** SHA-256 of the one-time link token. The token itself exists only in the email. */
  @Column(DataType.CHAR(64)) declare tokenHash: string | null;
  @Column(DataType.DATE(3)) declare sentAt: Date | null;
  @Column(DataType.DATE(3)) declare expiresAt: Date | null;
  @Column(DataType.DATE(3)) declare respondedAt: Date | null;
  @Column(DataType.STRING(160)) declare responderName: string | null;
  @Column(DataType.STRING(160)) declare responderTitle: string | null;
  @Column(DataType.STRING(500)) declare responderNote: string | null;
  @Column(DataType.STRING(45)) declare responderIp: string | null;
  @Column(id()) declare createdBy: string | null;
}

export const MODELS = [Tenant, User, Lawyer, Case, ClientDocument, AnswerRow, Consent, CaseEvent, CaseRequest, ApiKey, OAuthClient, RefreshToken, SsoConnection, AuditLog, ServiceFee, Payment, Conversation, ChatMessage, DocumentCheck, Issuer, VerificationRequest, VerificationShare];
