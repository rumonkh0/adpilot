import {
  DbMode,
  FunnelQuery,
  FunnelResponse,
  FunnelStepName,
  FunnelStepSummary,
  IngestFunnelStepsRequest,
  IngestOrSyncCountResponse,
  IngestSeoKeywordsRequest,
  SeoKeywordItem,
  SeoKeywordsQuery,
  SeoKeywordsResponse,
  SeoOpportunityTag,
  SyncGa4FunnelRequest,
  SyncGscRequest,
} from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Ga4DataClient } from '../../adapters/google-marketing/ga4.client';
import { SearchConsoleClient } from '../../adapters/google-marketing/gsc.client';
import {
  generateDemoFunnelSteps,
  generateDemoSeoKeywords,
} from '../../adapters/mock/generator/phase2-mock.generator';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { ConnectionUnavailableError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { ApiCallLogEntry } from '../../common/resilience/http-client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { roundTo } from './analytics.math';
import { Phase2AnalyticsRepository } from './phase2-analytics.repository';

const ORDERED_FUNNEL_STEPS: ReadonlyArray<{ step: FunnelStepName; order: number }> = [
  { step: 'VISIT', order: 1 },
  { step: 'VIEW_PRODUCT', order: 2 },
  { step: 'ADD_TO_CART', order: 3 },
  { step: 'CHECKOUT', order: 4 },
  { step: 'PURCHASE', order: 5 },
];

export interface FunnelDropOffSegment {
  readonly source: string;
  readonly device: string;
  readonly landingPage: string;
  readonly checkouts: number;
  readonly purchases: number;
  readonly dropOffRate: number;
}

@Injectable()
export class Phase2AnalyticsService {
  constructor(
    private readonly repo: Phase2AnalyticsRepository,
    private readonly auditService: AuditService,
    private readonly prisma: PrismaService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  private get dbMode(): DbMode {
    return this.envConfig.MODE.toUpperCase() as DbMode;
  }

  canAutoSyncGa4(): boolean {
    if (this.envConfig.MODE === 'demo') return true;
    const refreshToken =
      this.envConfig.GA4_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;
    return Boolean(
      this.envConfig.GA4_PROPERTY_ID &&
        this.envConfig.GOOGLE_ADS_CLIENT_ID &&
        this.envConfig.GOOGLE_ADS_CLIENT_SECRET &&
        refreshToken,
    );
  }

  canAutoSyncGsc(): boolean {
    if (this.envConfig.MODE === 'demo') return true;
    const refreshToken =
      this.envConfig.GSC_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;
    return Boolean(
      this.envConfig.GSC_SITE_URL &&
        this.envConfig.GOOGLE_ADS_CLIENT_ID &&
        this.envConfig.GOOGLE_ADS_CLIENT_SECRET &&
        refreshToken,
    );
  }

  private createApiCallLogger() {
    return async (entry: ApiCallLogEntry) => {
      try {
        await this.prisma.apiCallLog.create({
          data: {
            platform: entry.platform,
            mode: entry.mode,
            endpoint: entry.endpoint,
            statusCode: entry.statusCode,
            latencyMs: entry.latencyMs,
            retryCount: entry.retryCount,
            error: entry.error,
          },
        });
      } catch {
        // Never fail sync due to call log failure
      }
    };
  }

  // ───────────────────────── 1. WEBSITE FUNNEL (GA4) ─────────────────────────

  async getFunnel(query: FunnelQuery): Promise<FunnelResponse> {
    const rows = await this.repo.queryFunnelSteps(query);

    const totalsByStep = new Map<FunnelStepName, number>();
    const sourceStats = new Map<string, { visits: number; purchases: number }>();

    for (const r of rows) {
      const step = r.step as FunnelStepName;
      totalsByStep.set(step, (totalsByStep.get(step) ?? 0) + r.count);

      if (step === 'VISIT' || step === 'PURCHASE') {
        const s = sourceStats.get(r.source) ?? { visits: 0, purchases: 0 };
        if (step === 'VISIT') s.visits += r.count;
        if (step === 'PURCHASE') s.purchases += r.count;
        sourceStats.set(r.source, s);
      }
    }

    const topCount = totalsByStep.get('VISIT') ?? 0;
    const steps: FunnelStepSummary[] = [];
    let prevCount: number | null = null;

    for (const { step, order } of ORDERED_FUNNEL_STEPS) {
      const count = totalsByStep.get(step) ?? 0;
      const conversionRateFromPrevious =
        prevCount !== null && prevCount > 0 ? roundTo(count / prevCount, 4) : null;
      const dropOffRateFromPrevious =
        conversionRateFromPrevious !== null
          ? roundTo(Math.max(0, 1 - conversionRateFromPrevious), 4)
          : null;
      const conversionRateFromTop = topCount > 0 ? roundTo(count / topCount, 4) : null;

      steps.push({
        step,
        stepOrder: order,
        count,
        conversionRateFromPrevious,
        dropOffRateFromPrevious,
        conversionRateFromTop,
      });
      prevCount = count;
    }

    const purchaseCount = totalsByStep.get('PURCHASE') ?? 0;
    const overallConversionRate = topCount > 0 ? roundTo(purchaseCount / topCount, 4) : null;

    const bySource = Array.from(sourceStats.entries())
      .map(([source, s]) => ({
        source,
        visits: s.visits,
        purchases: s.purchases,
        overallConversionRate: s.visits > 0 ? roundTo(s.purchases / s.visits, 4) : null,
      }))
      .sort((a, b) => b.visits - a.visits);

    return {
      from: query.from,
      to: query.to,
      filters: {
        source: query.source ?? null,
        device: query.device ?? null,
        landingPage: query.landingPage ?? null,
      },
      steps,
      overallConversionRate,
      bySource,
    };
  }

  async getFunnelDropOffSegments(from: string, to: string): Promise<FunnelDropOffSegment[]> {
    const rows = await this.repo.queryFunnelSteps({ from, to });
    const bySeg = new Map<
      string,
      { source: string; device: string; landingPage: string; checkouts: number; purchases: number }
    >();

    for (const r of rows) {
      if (r.step !== 'CHECKOUT' && r.step !== 'PURCHASE') continue;
      const key = `${r.source}|${r.device}|${r.landingPage}`;
      const seg = bySeg.get(key) ?? {
        source: r.source,
        device: r.device,
        landingPage: r.landingPage,
        checkouts: 0,
        purchases: 0,
      };
      if (r.step === 'CHECKOUT') seg.checkouts += r.count;
      if (r.step === 'PURCHASE') seg.purchases += r.count;
      bySeg.set(key, seg);
    }

    return Array.from(bySeg.values())
      .filter((s) => s.checkouts >= 25)
      .map((s) => ({
        ...s,
        dropOffRate: roundTo(Math.max(0, 1 - s.purchases / s.checkouts), 4),
      }))
      .filter((s) => s.dropOffRate >= 0.6)
      .sort((a, b) => b.dropOffRate - a.dropOffRate);
  }

  async ingestFunnelSteps(
    body: IngestFunnelStepsRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(body.rows);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'funnel.ingest',
      entityType: 'FUNNEL_STEPS',
      entityId: null,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { rowsUpserted },
    });

    return { source: 'DIRECT_INGEST', rowsUpserted };
  }

  async syncFunnelFromGa4(
    body: SyncGa4FunnelRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    if (this.envConfig.MODE === 'demo') {
      const demoRows = generateDemoFunnelSteps(body.from, body.to);
      const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(demoRows);
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'funnel.sync',
        entityType: 'FUNNEL_STEPS',
        entityId: null,
        platform: 'GOOGLE',
        mode: this.dbMode,
        outcome: 'SUCCESS',
        after: { source: 'DEMO_GENERATOR', from: body.from, to: body.to, rowsUpserted },
      });
      return { source: 'DEMO_GENERATOR', rowsUpserted };
    }

    const propertyId = body.propertyId ?? this.envConfig.GA4_PROPERTY_ID;
    const clientId = this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret = this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken = this.envConfig.GA4_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;

    if (!propertyId || !clientId || !clientSecret || !refreshToken) {
      throw new ConnectionUnavailableError(
        'GA4 Data API sync requires GA4_PROPERTY_ID, GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET, and GA4_REFRESH_TOKEN (or GOOGLE_ADS_REFRESH_TOKEN with analytics.readonly scope).',
      );
    }

    const client = new Ga4DataClient({
      credentials: { clientId, clientSecret, refreshToken, propertyId },
      mode: this.dbMode,
      apiCallLogger: this.createApiCallLogger(),
    });
    const rows = await client.fetchFunnelSteps(body.from, body.to, propertyId);
    const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(rows);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'funnel.sync',
      entityType: 'FUNNEL_STEPS',
      entityId: propertyId,
      platform: 'GOOGLE',
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { source: 'GA4_DATA_API', from: body.from, to: body.to, rowsUpserted },
    });

    return { source: 'GA4_DATA_API', rowsUpserted };
  }

  // ───────────────────────── 2. SEARCH CONSOLE SEO KEYWORDS ─────────────────────────

  async getSeoKeywords(query: SeoKeywordsQuery): Promise<SeoKeywordsResponse> {
    const [rows, paidMap] = await Promise.all([
      this.repo.querySeoKeywords({
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
      }),
      this.repo.findActivePaidKeywordsWithSpend(query.from, query.to),
    ]);

    const grouped = new Map<
      string,
      { query: string; page: string; clicks: number; impressions: number; weightedPosSum: number }
    >();

    for (const r of rows) {
      const key = `${r.query.toLowerCase()}|${r.page}`;
      const existing = grouped.get(key) ?? {
        query: r.query.toLowerCase(),
        page: r.page,
        clicks: 0,
        impressions: 0,
        weightedPosSum: 0,
      };
      existing.clicks += r.clicks;
      existing.impressions += r.impressions;
      existing.weightedPosSum += Number(r.position) * Math.max(1, r.impressions);
      grouped.set(key, existing);
    }

    let items: SeoKeywordItem[] = Array.from(grouped.values()).map((g) => {
      const ctr = g.impressions > 0 ? roundTo(g.clicks / g.impressions, 4) : 0;
      const avgPosition =
        g.impressions > 0 ? roundTo(g.weightedPosSum / g.impressions, 2) : 0;
      const paidInfo = paidMap.get(g.query);
      const isPaidKeyword = Boolean(paidInfo);
      const paidCostMicros = paidInfo ? paidInfo.costMicros.toString() : '0';
      const paidCampaignNames = paidInfo ? paidInfo.campaignNames : [];

      let opportunityTag: SeoOpportunityTag = 'BALANCED';
      if (isPaidKeyword && avgPosition <= 2.5 && g.clicks >= 50) {
        opportunityTag = 'CANNIBALIZATION_RISK';
      } else if (!isPaidKeyword && g.impressions >= 500 && avgPosition >= 4.0) {
        opportunityTag = 'ORGANIC_GAP';
      } else if (g.impressions < 100) {
        opportunityTag = 'LOW_VOLUME';
      }

      return {
        query: g.query,
        page: g.page,
        clicks: g.clicks,
        impressions: g.impressions,
        ctr,
        avgPosition,
        isPaidKeyword,
        paidCampaignNames,
        paidCostMicros,
        opportunityTag,
      };
    });

    if (query.paidOverlapOnly) {
      items = items.filter((i) => i.isPaidKeyword);
    }

    items.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

    const totalClicks = items.reduce((sum, i) => sum + i.clicks, 0);
    const totalImpressions = items.reduce((sum, i) => sum + i.impressions, 0);
    const avgCtr = totalImpressions > 0 ? roundTo(totalClicks / totalImpressions, 4) : 0;
    const avgPosition =
      totalImpressions > 0
        ? roundTo(
            items.reduce((sum, i) => sum + i.avgPosition * i.impressions, 0) / totalImpressions,
            2,
          )
        : null;
    const paidOverlapQueries = items.filter((i) => i.isPaidKeyword).length;
    const organicGapQueries = items.filter((i) => i.opportunityTag === 'ORGANIC_GAP').length;

    const startOffset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const sliced = items.slice(startOffset, startOffset + query.limit);
    const nextCursor =
      startOffset + query.limit < items.length ? String(startOffset + query.limit) : null;

    return {
      from: query.from,
      to: query.to,
      summary: {
        totalClicks,
        totalImpressions,
        avgCtr,
        avgPosition,
        paidOverlapQueries,
        organicGapQueries,
      },
      data: sliced,
      nextCursor,
    };
  }

  async ingestSeoKeywords(
    body: IngestSeoKeywordsRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const rowsUpserted = await this.repo.bulkUpsertSeoKeywords(body.rows);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'seo.ingest',
      entityType: 'ORGANIC_KEYWORDS',
      entityId: null,
      platform: null,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { rowsUpserted },
    });

    return { source: 'DIRECT_INGEST', rowsUpserted };
  }

  async syncSeoFromGsc(
    body: SyncGscRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    if (this.envConfig.MODE === 'demo') {
      const paidKeywords = await this.repo.listDistinctPaidKeywordTexts();
      const demoRows = generateDemoSeoKeywords(body.from, body.to, paidKeywords);
      const rowsUpserted = await this.repo.bulkUpsertSeoKeywords(demoRows);

      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'seo.sync',
        entityType: 'ORGANIC_KEYWORDS',
        entityId: null,
        platform: 'GOOGLE',
        mode: this.dbMode,
        outcome: 'SUCCESS',
        after: { source: 'DEMO_GENERATOR', from: body.from, to: body.to, rowsUpserted },
      });

      return { source: 'DEMO_GENERATOR', rowsUpserted };
    }

    const siteUrl = body.siteUrl ?? this.envConfig.GSC_SITE_URL;
    const clientId = this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret = this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken = this.envConfig.GSC_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;

    if (!siteUrl || !clientId || !clientSecret || !refreshToken) {
      throw new ConnectionUnavailableError(
        'Search Console API sync requires GSC_SITE_URL, GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET, and GSC_REFRESH_TOKEN (or GOOGLE_ADS_REFRESH_TOKEN with webmasters.readonly scope).',
      );
    }

    const client = new SearchConsoleClient({
      credentials: { clientId, clientSecret, refreshToken, siteUrl },
      mode: this.dbMode,
      apiCallLogger: this.createApiCallLogger(),
    });
    const rows = await client.fetchSearchAnalytics(body.from, body.to, siteUrl);
    const rowsUpserted = await this.repo.bulkUpsertSeoKeywords(rows);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'seo.sync',
      entityType: 'ORGANIC_KEYWORDS',
      entityId: siteUrl,
      platform: 'GOOGLE',
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { source: 'GSC_API', from: body.from, to: body.to, rowsUpserted },
    });

    return { source: 'GSC_API', rowsUpserted };
  }
}
