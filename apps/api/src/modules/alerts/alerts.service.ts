import {
  AlertItem,
  AlertsQuery,
  AlertsResponse,
  UpdateAlertRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Alert } from '@prisma/client';
import { NotFoundError } from '../../common/errors/adpilot.error';
import { AnalyticsService } from '../analytics/analytics.service';
import { AlertsRepository } from './alerts.repository';

function mapAlert(a: Alert): AlertItem {
  return {
    id: a.id,
    type: a.type,
    severity: a.severity,
    status: a.status,
    platform: a.platform,
    entityType: a.entityType,
    entityId: a.entityId,
    title: a.title,
    message: a.message,
    data:
      typeof a.data === 'object' && a.data !== null && !Array.isArray(a.data)
        ? (a.data as Record<string, unknown>)
        : null,
    detectedAt: a.detectedAt.toISOString(),
    resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
  };
}

@Injectable()
export class AlertsService {
  constructor(
    private readonly repo: AlertsRepository,
    private readonly analyticsService: AnalyticsService,
  ) {}

  async list(query: AlertsQuery): Promise<AlertsResponse> {
    const { items, nextCursor } = await this.repo.list(query);
    return {
      data: items.map(mapAlert),
      nextCursor,
    };
  }

  async updateStatus(id: string, body: UpdateAlertRequest): Promise<AlertItem> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError(`Alert ${id} was not found.`);
    }
    const updated = await this.repo.updateStatus(id, body.status);
    return mapAlert(updated);
  }

  /**
   * Scans persisted analytics data and upserts deduplicated alerts for:
   * - CREATIVE_FATIGUE
   * - BUDGET_LIMITED
   * - TRACKING_BROKEN
   * - SPEND_PACING
   */
  async detectAndUpsertAlerts(from?: string, to?: string): Promise<{ detected: number }> {
    let detected = 0;

    // 1. Creative Fatigue
    const fatigue = await this.analyticsService.getCreativeFatigue({
      from,
      to,
      compareTo: 'none',
    });
    for (const f of fatigue.data) {
      await this.repo.upsertByDedupeKey({
        dedupeKey: `CREATIVE_FATIGUE:${f.adId}`,
        type: 'CREATIVE_FATIGUE',
        severity: f.severity,
        platform: f.platform,
        entityType: 'AD',
        entityId: f.adId,
        title: `Creative fatigue: ${f.name}`,
        message: `Frequency rose from ${f.frequency.start} to ${f.frequency.end} while CTR fell from ${(f.ctr.start * 100).toFixed(2)}% to ${(f.ctr.end * 100).toFixed(2)}%.`,
        data: {
          creativeId: f.creativeId,
          frequency: f.frequency,
          ctr: f.ctr,
          estimatedWasteMicros: f.estimatedWasteMicros,
        },
      });
      detected += 1;
    }

    // 2. Budget-Limited Google Campaigns
    const googleCampaigns = await this.analyticsService.getCampaignsTable({
      from,
      to,
      platform: 'GOOGLE',
      level: 'campaign',
      compareTo: 'none',
      sort: 'costMicros',
      order: 'desc',
      limit: 50,
    });
    for (const c of googleCampaigns.data) {
      const lostBudget = c.metrics.lostIsBudget ?? 0;
      if (lostBudget >= 0.25 && c.metrics.roas >= 3.0) {
        await this.repo.upsertByDedupeKey({
          dedupeKey: `BUDGET_LIMITED:${c.id}`,
          type: 'BUDGET_LIMITED',
          severity: 'WARNING',
          platform: 'GOOGLE',
          entityType: 'CAMPAIGN',
          entityId: c.id,
          title: `Budget-limited campaign: ${c.name}`,
          message: `Losing ${(lostBudget * 100).toFixed(1)}% impression share due to budget with ${c.metrics.roas}x ROAS.`,
          data: {
            lostIsBudget: lostBudget,
            lostIsRank: c.metrics.lostIsRank ?? 0,
            roas: c.metrics.roas,
          },
        });
        detected += 1;
      }
    }

    // 3. Tracking Broken & Double-Claim Discrepancies
    const crossChannel = await this.analyticsService.getCrossChannel({
      from,
      to,
      compareTo: 'none',
    });
    for (const disc of crossChannel.discrepancies) {
      if (disc.type === 'TRACKING_BROKEN') {
        await this.repo.upsertByDedupeKey({
          dedupeKey: `TRACKING_BROKEN:${disc.date}`,
          type: 'TRACKING_BROKEN',
          severity: 'CRITICAL',
          platform: null,
          entityType: null,
          entityId: null,
          title: `Conversion tracking outage on ${disc.date}`,
          message: disc.note,
          data: { date: disc.date, actualOrders: disc.orders },
        });
        detected += 1;
      }
    }

    return { detected };
  }
}
