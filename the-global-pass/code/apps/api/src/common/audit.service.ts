import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { AuditLog } from '../database/models';
import type { Principal } from './principal';

export interface AuditEntry {
  action: string;
  principal?: Principal | null;
  tenantId?: string | null;
  entity?: string;
  entityId?: string;
  ip?: string | null;
  meta?: Record<string, unknown>;
}

/** Append-only record of security-relevant actions. A failure to write is logged, never thrown. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  constructor(@InjectModel(AuditLog) private readonly logs: typeof AuditLog) {}

  async record(e: AuditEntry): Promise<void> {
    try {
      await this.logs.create({
        tenantId: e.principal?.tenantId ?? e.tenantId ?? null,
        actorKind: e.principal?.kind ?? 'anonymous',
        actorId: e.principal?.id ?? null,
        action: e.action,
        entity: e.entity ?? null,
        entityId: e.entityId ?? null,
        ip: e.ip ?? null,
        meta: e.meta ?? null,
      });
    } catch (err) {
      this.logger.error(`audit write failed for ${e.action}`, err instanceof Error ? err.stack : undefined);
    }
  }
}
