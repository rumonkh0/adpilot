import { AuditLogQuery, AuditOutcomeType, DbMode, Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { AuditLog, AuditOutcome, Mode, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateAuditLogInput {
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
  readonly before?: Prisma.InputJsonValue | null;
  readonly after?: Prisma.InputJsonValue | null;
  readonly draftId?: string | null;
}

@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateAuditLogInput): Promise<AuditLog> {
    return this.prisma.auditLog.create({
      data: {
        requestId: input.requestId,
        actor: input.actor,
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        platform: input.platform ?? null,
        mode: input.mode as Mode,
        outcome: input.outcome as AuditOutcome,
        reason: input.reason ?? null,
        before: input.before !== undefined && input.before !== null ? input.before : Prisma.JsonNull,
        after: input.after !== undefined && input.after !== null ? input.after : Prisma.JsonNull,
        draftId: input.draftId ?? null,
      },
    });
  }

  async list(query: AuditLogQuery): Promise<{ items: AuditLog[]; nextCursor: string | null }> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.actor ? { actor: query.actor } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.outcome ? { outcome: query.outcome as AuditOutcome } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };

    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore && items.length > 0 ? (items[items.length - 1]?.id ?? null) : null;
    return { items, nextCursor };
  }
}
