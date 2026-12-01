import {
  AlertSeverityType,
  AlertsQuery,
  AlertStatusType,
  EntityType,
  Platform,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  Alert,
  AlertSeverity,
  AlertStatus,
  EntityType as PrismaEntityType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AlertsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AlertsQuery): Promise<{ items: Alert[]; nextCursor: string | null }> {
    const where: Prisma.AlertWhereInput = {
      ...(query.status ? { status: query.status as AlertStatus } : {}),
      ...(query.severity ? { severity: query.severity as AlertSeverity } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
    };

    const rows = await this.prisma.alert.findMany({
      where,
      orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore && items.length > 0 ? (items[items.length - 1]?.id ?? null) : null;
    return { items, nextCursor };
  }

  async findById(id: string): Promise<Alert | null> {
    return this.prisma.alert.findUnique({ where: { id } });
  }

  async updateStatus(id: string, status: AlertStatusType): Promise<Alert> {
    return this.prisma.alert.update({
      where: { id },
      data: {
        status: status as AlertStatus,
        resolvedAt: status === 'RESOLVED' ? new Date() : null,
      },
    });
  }

  async upsertByDedupeKey(input: {
    dedupeKey: string;
    type: string;
    severity: AlertSeverityType;
    platform?: Platform | null;
    entityType?: EntityType | null;
    entityId?: string | null;
    title: string;
    message: string;
    data?: Record<string, unknown> | null;
  }): Promise<Alert> {
    return this.prisma.alert.upsert({
      where: { dedupeKey: input.dedupeKey },
      update: {
        severity: input.severity as AlertSeverity,
        title: input.title,
        message: input.message,
        data: input.data ? (input.data as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
      create: {
        dedupeKey: input.dedupeKey,
        type: input.type,
        severity: input.severity as AlertSeverity,
        status: AlertStatus.OPEN,
        platform: input.platform ?? null,
        entityType: (input.entityType as PrismaEntityType | undefined) ?? null,
        entityId: input.entityId ?? null,
        title: input.title,
        message: input.message,
        data: input.data ? (input.data as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
  }
}
