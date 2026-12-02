import {
  AuditLogItem,
  AuditLogQuery,
  AuditLogResponse,
  AuditOutcomeType,
  DbMode,
  Platform,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { AuditLog, Prisma } from '@prisma/client';
import { serializeValueForJson } from '../../common/serialization/bigint-decimal.interceptor';
import { AuditRepository } from './audit.repository';

export interface RecordAuditParams {
  readonly requestId: string;
  readonly actor: string;
  readonly actorUserId?: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string | null;
  readonly platform?: Platform | null;
  readonly mode: DbMode;
  readonly outcome: AuditOutcomeType;
  readonly reason?: string | null;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly draftId?: string | null;
}

function mapAudit(row: AuditLog): AuditLogItem {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    requestId: row.requestId,
    actor: row.actor,
    actorUserId: row.actorUserId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    platform: row.platform,
    mode: row.mode,
    outcome: row.outcome,
    reason: row.reason,
    before: row.before ?? null,
    after: row.after ?? null,
    draftId: row.draftId,
  };
}

@Injectable()
export class AuditService {
  constructor(private readonly repo: AuditRepository) {}

  async record(params: RecordAuditParams): Promise<AuditLogItem> {
    const safeBefore =
      params.before !== undefined && params.before !== null
        ? (serializeValueForJson(params.before) as Prisma.InputJsonValue)
        : null;
    const safeAfter =
      params.after !== undefined && params.after !== null
        ? (serializeValueForJson(params.after) as Prisma.InputJsonValue)
        : null;

    const created = await this.repo.create({
      requestId: params.requestId,
      actor: params.actor,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      platform: params.platform ?? null,
      mode: params.mode,
      outcome: params.outcome,
      reason: params.reason ?? null,
      before: safeBefore,
      after: safeAfter,
      draftId: params.draftId ?? null,
    });

    return mapAudit(created);
  }

  async list(query: AuditLogQuery): Promise<AuditLogResponse> {
    const { items, nextCursor } = await this.repo.list(query);
    return {
      data: items.map(mapAudit),
      nextCursor,
    };
  }
}
