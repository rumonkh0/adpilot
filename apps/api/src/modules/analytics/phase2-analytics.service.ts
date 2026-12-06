import {
  DbMode,
  FunnelQuery,
  FunnelResponse,
  FunnelStepName,
  FunnelStepSummary,
  Ga4LandingPageRow,
  Ga4LandingPagesQuery,
  Ga4LandingPagesResponse,
  Ga4OverviewQuery,
  Ga4OverviewResponse,
  Ga4OverviewTotals,
  IngestFunnelStepsRequest,
  IngestOrSyncCountResponse,
  IngestSeoKeywordsRequest,
  SeoKeywordItem,
  SeoKeywordsQuery,
  SeoKeywordsResponse,
  SeoOpportunityTag,
  SyncGa4FullRequest,
  SyncGa4FullResponse,
  SyncGa4FunnelRequest,
  SyncGscRequest,
} from '@adpilot/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Ga4TrafficDaily } from '@prisma/client';
import {
  MARKETING_SOURCE_FACTORY,
  MarketingSourceFactory,
} from '../../adapters/google-marketing/marketing-sources';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateUtc, splitDateChunks } from '../../common/dates/date.utils';
import { ConnectionUnavailableError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import { ConnectionsService } from '../connections/connections.service';
import { computeBigIntDeltaPct, computeDeltaPct, roundTo } from './analytics.math';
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
    @Inject(MARKETING_SOURCE_FACTORY) private readonly marketingSources: MarketingSourceFactory,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
    @Optional() private readonly connectionsService?: ConnectionsService,
  ) {}

  private get dbMode(): DbMode {
    return this.envConfig.MODE.toUpperCase() as DbMode;
  }

  private async trackMarketingSync<T>(
    provider: 'GA4' | 'GSC',
    ctx: RequestContext,
    operation: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await Promise.allSettled([
        this.repo.markMarketingIntegrationSyncFailed(provider, reason),
        this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor,
          actorUserId: ctx.actorUserId ?? null,
          action: 'marketing.sync',
          entityType: provider,
          entityId: null,
          platform: 'GOOGLE',
          mode: this.dbMode,
          outcome: 'FAILED',
          reason,
        }),
      ]);
      throw error;
    }
  }

  private async reportingSource(provider: 'GA4' | 'GSC'): Promise<string> {
    const config = await this.connectionsService?.resolveMarketingConfig(provider);
    const mode = config?.mode ?? this.dbMode;
    const id = config?.externalPropertyId ??
      (provider === 'GA4' ? this.envConfig.GA4_PROPERTY_ID : this.envConfig.GSC_SITE_URL);
    if (mode === 'DEMO') return provider === 'GA4' ? 'demo:ga4' : 'demo:gsc';
    return provider === 'GA4' ? (id ?? '').replace(/^properties\//, '') : id ?? '';
  }

  async canAutoSyncGa4(): Promise<boolean> {
    if (this.envConfig.MODE === 'demo') return true;
    if (this.connectionsService) {
      const cfg = await this.connectionsService.resolveMarketingConfig('GA4');
      if (cfg.mode === 'DEMO') return true;
      if (cfg.externalPropertyId && cfg.credentials) return true;
    }
    const clientId = this.envConfig.GA4_CLIENT_ID ?? this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret = this.envConfig.GA4_CLIENT_SECRET ?? this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken =
      this.envConfig.GA4_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;
    return Boolean(this.envConfig.GA4_PROPERTY_ID && clientId && clientSecret && refreshToken);
  }

  async canAutoSyncGsc(): Promise<boolean> {
    if (this.envConfig.MODE === 'demo') return true;
    if (this.connectionsService) {
      const cfg = await this.connectionsService.resolveMarketingConfig('GSC');
      if (cfg.mode === 'DEMO') return true;
      if (cfg.externalPropertyId && cfg.credentials) return true;
    }
    const refreshToken =
      this.envConfig.GSC_REFRESH_TOKEN ?? this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;
    return Boolean(
      this.envConfig.GSC_SITE_URL &&
        (this.envConfig.GSC_CLIENT_ID ?? this.envConfig.GOOGLE_ADS_CLIENT_ID) &&
        (this.envConfig.GSC_CLIENT_SECRET ?? this.envConfig.GOOGLE_ADS_CLIENT_SECRET) &&
        refreshToken,
    );
  }

  // ───────────────────────── 1. WEBSITE FUNNEL (GA4) ─────────────────────────

  async getFunnel(query: FunnelQuery): Promise<FunnelResponse> {
    const rows = await this.repo.queryFunnelSteps(query, await this.reportingSource('GA4'));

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
    const rows = await this.repo.queryFunnelSteps({ from, to }, await this.reportingSource('GA4'));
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
    const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(body.rows, await this.reportingSource('GA4'));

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

  async syncFunnelFromGa4(body: SyncGa4FunnelRequest, ctx: RequestContext): Promise<IngestOrSyncCountResponse> {
    return this.trackMarketingSync('GA4', ctx, () => this.runFunnelFromGa4(body, ctx));
  }

  private async runFunnelFromGa4(
    body: SyncGa4FunnelRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const cfg = this.connectionsService
      ? await this.connectionsService.resolveMarketingConfig('GA4')
      : null;
    const effectiveMode = cfg?.mode ?? this.dbMode;

    if (effectiveMode === 'DEMO') {
      const demoRows = this.marketingSources.generateDemoFunnelSteps(body.from, body.to);
      const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(demoRows, 'demo:ga4');
      await this.repo.markMarketingIntegrationSynced('GA4');
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'funnel.sync',
        entityType: 'FUNNEL_STEPS',
        entityId: null,
        platform: 'GOOGLE',
        mode: effectiveMode,
        outcome: 'SUCCESS',
        after: { source: 'DEMO_GENERATOR', from: body.from, to: body.to, rowsUpserted },
      });
      return { source: 'DEMO_GENERATOR', rowsUpserted };
    }

    const propertyId = body.propertyId ?? cfg?.externalPropertyId ?? this.envConfig.GA4_PROPERTY_ID;
    const clientId =
      cfg?.credentials?.clientId ??
      this.envConfig.GA4_CLIENT_ID ??
      this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret =
      cfg?.credentials?.clientSecret ??
      this.envConfig.GA4_CLIENT_SECRET ??
      this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken =
      cfg?.credentials?.refreshToken ??
      this.envConfig.GA4_REFRESH_TOKEN ??
      this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;

    if (!propertyId || !clientId || !clientSecret || !refreshToken) {
      throw new ConnectionUnavailableError(
        'GA4 Data API sync requires GA4 Property ID and OAuth2 credentials (Client ID, Client Secret, Refresh Token with analytics.readonly scope).',
      );
    }

    const client = this.marketingSources.createGa4Source(
      { clientId, clientSecret, refreshToken, propertyId },
      effectiveMode,
      ctx.requestId,
    );
    const rows = await client.fetchFunnelSteps(body.from, body.to, propertyId);
    const rowsUpserted = await this.repo.bulkUpsertFunnelSteps(rows, propertyId.replace(/^properties\//, ''));
    await this.repo.markMarketingIntegrationSynced('GA4');

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'funnel.sync',
      entityType: 'FUNNEL_STEPS',
      entityId: propertyId,
      platform: 'GOOGLE',
      mode: effectiveMode,
      outcome: 'SUCCESS',
      after: { source: 'GA4_DATA_API', from: body.from, to: body.to, rowsUpserted },
    });

    return { source: 'GA4_DATA_API', rowsUpserted };
  }

  // ───────────────────────── 1B. FULL GA4 TRAFFIC & LANDING PAGES ─────────────────────────

  async syncFullFromGa4(body: SyncGa4FullRequest, ctx: RequestContext): Promise<SyncGa4FullResponse> {
    return this.trackMarketingSync('GA4', ctx, () => this.runFullFromGa4(body, ctx));
  }

  private async runFullFromGa4(
    body: SyncGa4FullRequest,
    ctx: RequestContext,
  ): Promise<SyncGa4FullResponse> {
    const cfg = this.connectionsService
      ? await this.connectionsService.resolveMarketingConfig('GA4')
      : null;
    const effectiveMode = cfg?.mode ?? this.dbMode;

    if (effectiveMode === 'DEMO') {
      const propertyId = body.propertyId ?? cfg?.externalPropertyId ?? '334455667';
      const activeCampaigns = await this.repo.listActiveCampaignNames();
      const trafficRows = this.marketingSources
        .generateDemoGa4Traffic(body.from, body.to, activeCampaigns)
        .map((r) => ({ ...r, propertyId: 'demo:ga4' }));
      const lpRows = this.marketingSources
        .generateDemoGa4LandingPages(body.from, body.to)
        .map((r) => ({ ...r, propertyId: 'demo:ga4' }));
      const funnelRows = this.marketingSources.generateDemoFunnelSteps(body.from, body.to);

      const [trafficRowsUpserted, landingPageRowsUpserted, funnelRowsUpserted] = await Promise.all([
        this.repo.bulkUpsertGa4Traffic(trafficRows),
        this.repo.bulkUpsertGa4LandingPages(lpRows),
        this.repo.bulkUpsertFunnelSteps(funnelRows, 'demo:ga4'),
      ]);
      await this.repo.markMarketingIntegrationSynced('GA4');

      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor,
        actorUserId: ctx.actorUserId ?? null,
        action: 'ga4.sync_full',
        entityType: 'GA4',
        entityId: propertyId,
        platform: 'GOOGLE',
        mode: effectiveMode,
        outcome: 'SUCCESS',
        after: {
          source: 'DEMO_GENERATOR',
          from: body.from,
          to: body.to,
          trafficRowsUpserted,
          landingPageRowsUpserted,
          funnelRowsUpserted,
        },
      });

      return {
        source: 'DEMO_GENERATOR',
        propertyId,
        trafficRowsUpserted,
        landingPageRowsUpserted,
        funnelRowsUpserted,
      };
    }

    const propertyId = body.propertyId ?? cfg?.externalPropertyId ?? this.envConfig.GA4_PROPERTY_ID;
    const clientId =
      cfg?.credentials?.clientId ??
      this.envConfig.GA4_CLIENT_ID ??
      this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret =
      cfg?.credentials?.clientSecret ??
      this.envConfig.GA4_CLIENT_SECRET ??
      this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken =
      cfg?.credentials?.refreshToken ??
      this.envConfig.GA4_REFRESH_TOKEN ??
      this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;

    if (!propertyId || !clientId || !clientSecret || !refreshToken) {
      throw new ConnectionUnavailableError(
        'GA4 Data API sync requires GA4 Property ID and OAuth2 credentials (Client ID, Client Secret, Refresh Token with analytics.readonly scope).',
      );
    }

    const client = this.marketingSources.createGa4Source(
      { clientId, clientSecret, refreshToken, propertyId },
      effectiveMode,
      ctx.requestId,
    );

    // Warm cached access token on the first call, then fetch remaining reports concurrently
    const trafficRows = await client.fetchTrafficAcquisition(body.from, body.to, propertyId);
    const [lpRows, funnelRows] = await Promise.all([
      client.fetchLandingPages(body.from, body.to, propertyId),
      client.fetchFunnelSteps(body.from, body.to, propertyId),
    ]);

    const cleanPropId = propertyId.replace(/^properties\//, '');
    const { trafficRowsUpserted, landingPageRowsUpserted, funnelRowsUpserted } =
      await this.repo.syncAllGa4FactsAtomically({
        trafficRows,
        landingPageRows: lpRows,
        funnelRows,
        propertyId: cleanPropId,
      });

    const isPropertyOverride =
      body.propertyId && cfg?.externalPropertyId
        ? body.propertyId.replace(/^properties\//, '') !==
          cfg.externalPropertyId.replace(/^properties\//, '')
        : false;
    if (!isPropertyOverride) {
      await this.repo.markMarketingIntegrationSynced('GA4');
    }

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'ga4.sync_full',
      entityType: 'GA4',
      entityId: propertyId,
      platform: 'GOOGLE',
      mode: effectiveMode,
      outcome: 'SUCCESS',
      after: {
        source: 'GA4_DATA_API',
        from: body.from,
        to: body.to,
        trafficRowsUpserted,
        landingPageRowsUpserted,
        funnelRowsUpserted,
      },
    });

    return {
      source: 'GA4_DATA_API',
      propertyId,
      trafficRowsUpserted,
      landingPageRowsUpserted,
      funnelRowsUpserted,
    };
  }

  private aggregateGa4TrafficTotals(rows: readonly Ga4TrafficDaily[]): {
    totals: Ga4OverviewTotals;
    revenueMicrosBigInt: bigint;
    currency: string;
  } {
    let sessions = 0;
    let totalUsers = 0;
    let newUsers = 0;
    let engagedSessions = 0;
    let eventCount = 0;
    let conversions = 0;
    let weightedBounceSum = 0;
    let weightedDurationSum = 0;
    let revenueMicros = 0n;
    const currency = rows[0]?.currency ?? this.envConfig.WORKSPACE_CURRENCY;

    for (const r of rows) {
      sessions += r.sessions;
      totalUsers += r.totalUsers;
      newUsers += r.newUsers;
      engagedSessions += r.engagedSessions;
      eventCount += r.eventCount;
      conversions += Number(r.conversions);
      revenueMicros += r.purchaseRevenueMicros;
      weightedBounceSum += Number(r.bounceRate) * r.sessions;
      weightedDurationSum += Number(r.avgSessionDurationSec) * r.sessions;
    }

    return {
      currency,
      revenueMicrosBigInt: revenueMicros,
      totals: {
        sessions,
        totalUsers,
        newUsers,
        engagedSessions,
        engagementRate: sessions > 0 ? roundTo(engagedSessions / sessions, 4) : 0,
        bounceRate: sessions > 0 ? roundTo(weightedBounceSum / sessions, 4) : 0,
        avgSessionDurationSec: sessions > 0 ? roundTo(weightedDurationSum / sessions, 2) : 0,
        eventCount,
        conversions: roundTo(conversions, 2),
        purchaseRevenueMicros: revenueMicros.toString(),
      },
    };
  }

  async getGa4Overview(query: Ga4OverviewQuery): Promise<Ga4OverviewResponse> {
    const startMs = new Date(`${query.from}T00:00:00.000Z`).getTime();
    const endMs = new Date(`${query.to}T00:00:00.000Z`).getTime();
    const len = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
    const prevTo = addDaysUtc(query.from, -1);
    const prevFrom = addDaysUtc(prevTo, -(len - 1));

    const propertyId = await this.reportingSource('GA4');
    const [currentRows, prevRows] = await Promise.all([
      this.repo.queryGa4Traffic(query.from, query.to, {
        propertyId,
        channelGroup: query.channelGroup,
        device: query.device,
      }),
      query.compareTo === 'previous'
        ? this.repo.queryGa4Traffic(prevFrom, prevTo, {
            propertyId,
            channelGroup: query.channelGroup,
            device: query.device,
          })
        : Promise.resolve([]),
    ]);

    const current = this.aggregateGa4TrafficTotals(currentRows);
    const prev = this.aggregateGa4TrafficTotals(prevRows);

    const byDate = new Map<
      string,
      { sessions: number; totalUsers: number; engagedSessions: number; conversions: number; rev: bigint }
    >();
    const byChannel = new Map<
      string,
      {
        sessions: number;
        totalUsers: number;
        engagedSessions: number;
        weightedBounce: number;
        conversions: number;
        rev: bigint;
      }
    >();
    const bySourceMedium = new Map<
      string,
      {
        source: string;
        medium: string;
        campaign: string;
        channelGroup: string;
        sessions: number;
        totalUsers: number;
        newUsers: number;
        engagedSessions: number;
        weightedBounce: number;
        weightedDuration: number;
        conversions: number;
        rev: bigint;
      }
    >();
    const byDevice = new Map<
      string,
      {
        sessions: number;
        totalUsers: number;
        engagedSessions: number;
        weightedBounce: number;
        conversions: number;
        rev: bigint;
      }
    >();

    for (const r of currentRows) {
      const dateStr = formatIsoDateUtc(r.date);
      const d = byDate.get(dateStr) ?? {
        sessions: 0,
        totalUsers: 0,
        engagedSessions: 0,
        conversions: 0,
        rev: 0n,
      };
      d.sessions += r.sessions;
      d.totalUsers += r.totalUsers;
      d.engagedSessions += r.engagedSessions;
      d.conversions += Number(r.conversions);
      d.rev += r.purchaseRevenueMicros;
      byDate.set(dateStr, d);

      const cg = byChannel.get(r.defaultChannelGroup) ?? {
        sessions: 0,
        totalUsers: 0,
        engagedSessions: 0,
        weightedBounce: 0,
        conversions: 0,
        rev: 0n,
      };
      cg.sessions += r.sessions;
      cg.totalUsers += r.totalUsers;
      cg.engagedSessions += r.engagedSessions;
      cg.weightedBounce += Number(r.bounceRate) * r.sessions;
      cg.conversions += Number(r.conversions);
      cg.rev += r.purchaseRevenueMicros;
      byChannel.set(r.defaultChannelGroup, cg);

      const smKey = `${r.sessionSource}|${r.sessionMedium}|${r.sessionCampaignName}|${r.defaultChannelGroup}`;
      const sm = bySourceMedium.get(smKey) ?? {
        source: r.sessionSource,
        medium: r.sessionMedium,
        campaign: r.sessionCampaignName,
        channelGroup: r.defaultChannelGroup,
        sessions: 0,
        totalUsers: 0,
        newUsers: 0,
        engagedSessions: 0,
        weightedBounce: 0,
        weightedDuration: 0,
        conversions: 0,
        rev: 0n,
      };
      sm.sessions += r.sessions;
      sm.totalUsers += r.totalUsers;
      sm.newUsers += r.newUsers;
      sm.engagedSessions += r.engagedSessions;
      sm.weightedBounce += Number(r.bounceRate) * r.sessions;
      sm.weightedDuration += Number(r.avgSessionDurationSec) * r.sessions;
      sm.conversions += Number(r.conversions);
      sm.rev += r.purchaseRevenueMicros;
      bySourceMedium.set(smKey, sm);

      const dev = byDevice.get(r.deviceCategory) ?? {
        sessions: 0,
        totalUsers: 0,
        engagedSessions: 0,
        weightedBounce: 0,
        conversions: 0,
        rev: 0n,
      };
      dev.sessions += r.sessions;
      dev.totalUsers += r.totalUsers;
      dev.engagedSessions += r.engagedSessions;
      dev.weightedBounce += Number(r.bounceRate) * r.sessions;
      dev.conversions += Number(r.conversions);
      dev.rev += r.purchaseRevenueMicros;
      byDevice.set(r.deviceCategory, dev);
    }

    return {
      from: query.from,
      to: query.to,
      ...(query.compareTo === 'previous' ? { compareTo: { from: prevFrom, to: prevTo } } : {}),
      currency: current.currency,
      totals: current.totals,
      ...(query.compareTo === 'previous'
        ? {
            deltaPct: {
              sessions: computeDeltaPct(current.totals.sessions, prev.totals.sessions),
              totalUsers: computeDeltaPct(current.totals.totalUsers, prev.totals.totalUsers),
              engagementRate: computeDeltaPct(
                current.totals.engagementRate,
                prev.totals.engagementRate,
              ),
              conversions: computeDeltaPct(current.totals.conversions, prev.totals.conversions),
              purchaseRevenueMicros: computeBigIntDeltaPct(
                current.revenueMicrosBigInt,
                prev.revenueMicrosBigInt,
              ),
            },
          }
        : {}),
      timeseries: Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, d]) => ({
          date,
          sessions: d.sessions,
          totalUsers: d.totalUsers,
          engagedSessions: d.engagedSessions,
          conversions: roundTo(d.conversions, 2),
          purchaseRevenueMicros: d.rev.toString(),
        })),
      byChannelGroup: Array.from(byChannel.entries())
        .map(([channelGroup, c]) => ({
          channelGroup,
          sessions: c.sessions,
          totalUsers: c.totalUsers,
          engagedSessions: c.engagedSessions,
          engagementRate: c.sessions > 0 ? roundTo(c.engagedSessions / c.sessions, 4) : 0,
          bounceRate: c.sessions > 0 ? roundTo(c.weightedBounce / c.sessions, 4) : 0,
          conversions: roundTo(c.conversions, 2),
          purchaseRevenueMicros: c.rev.toString(),
        }))
        .sort((a, b) => b.sessions - a.sessions),
      bySourceMedium: Array.from(bySourceMedium.values())
        .map((s) => ({
          source: s.source,
          medium: s.medium,
          campaign: s.campaign,
          channelGroup: s.channelGroup,
          sessions: s.sessions,
          totalUsers: s.totalUsers,
          newUsers: s.newUsers,
          engagementRate: s.sessions > 0 ? roundTo(s.engagedSessions / s.sessions, 4) : 0,
          bounceRate: s.sessions > 0 ? roundTo(s.weightedBounce / s.sessions, 4) : 0,
          avgSessionDurationSec:
            s.sessions > 0 ? roundTo(s.weightedDuration / s.sessions, 2) : 0,
          conversions: roundTo(s.conversions, 2),
          purchaseRevenueMicros: s.rev.toString(),
        }))
        .sort((a, b) => b.sessions - a.sessions)
        .slice(0, 100),
      byDevice: Array.from(byDevice.entries())
        .map(([deviceCategory, d]) => ({
          deviceCategory,
          sessions: d.sessions,
          totalUsers: d.totalUsers,
          engagementRate: d.sessions > 0 ? roundTo(d.engagedSessions / d.sessions, 4) : 0,
          bounceRate: d.sessions > 0 ? roundTo(d.weightedBounce / d.sessions, 4) : 0,
          conversions: roundTo(d.conversions, 2),
          purchaseRevenueMicros: d.rev.toString(),
        }))
        .sort((a, b) => b.sessions - a.sessions),
    };
  }

  async getGa4LandingPages(query: Ga4LandingPagesQuery): Promise<Ga4LandingPagesResponse> {
    const rows = await this.repo.queryGa4LandingPages(query, await this.reportingSource('GA4'));
    const currency = rows[0]?.currency ?? this.envConfig.WORKSPACE_CURRENCY;
    const grouped = new Map<
      string,
      {
        landingPage: string;
        sessionSourceMedium: string;
        sessions: number;
        totalUsers: number;
        engagedSessions: number;
        weightedBounce: number;
        weightedDuration: number;
        conversions: number;
        rev: bigint;
      }
    >();

    for (const r of rows) {
      const k = `${r.landingPage}|${r.sessionSourceMedium}`;
      const g = grouped.get(k) ?? {
        landingPage: r.landingPage,
        sessionSourceMedium: r.sessionSourceMedium,
        sessions: 0,
        totalUsers: 0,
        engagedSessions: 0,
        weightedBounce: 0,
        weightedDuration: 0,
        conversions: 0,
        rev: 0n,
      };
      g.sessions += r.sessions;
      g.totalUsers += r.totalUsers;
      g.engagedSessions += r.engagedSessions;
      g.weightedBounce += Number(r.bounceRate) * r.sessions;
      g.weightedDuration += Number(r.avgSessionDurationSec) * r.sessions;
      g.conversions += Number(r.conversions);
      g.rev += r.purchaseRevenueMicros;
      grouped.set(k, g);
    }

    const items: Ga4LandingPageRow[] = Array.from(grouped.values())
      .map((g) => ({
        landingPage: g.landingPage,
        sessionSourceMedium: g.sessionSourceMedium,
        sessions: g.sessions,
        totalUsers: g.totalUsers,
        engagedSessions: g.engagedSessions,
        engagementRate: g.sessions > 0 ? roundTo(g.engagedSessions / g.sessions, 4) : 0,
        bounceRate: g.sessions > 0 ? roundTo(g.weightedBounce / g.sessions, 4) : 0,
        avgSessionDurationSec: g.sessions > 0 ? roundTo(g.weightedDuration / g.sessions, 2) : 0,
        conversions: roundTo(g.conversions, 2),
        purchaseRevenueMicros: g.rev.toString(),
      }))
      .sort((a, b) => b.sessions - a.sessions);

    const startOffset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
    const sliced = items.slice(startOffset, startOffset + query.limit);
    const nextCursor =
      startOffset + query.limit < items.length ? String(startOffset + query.limit) : null;

    return {
      from: query.from,
      to: query.to,
      currency,
      data: sliced,
      nextCursor,
    };
  }

  // ───────────────────────── 2. SEARCH CONSOLE SEO KEYWORDS ─────────────────────────

  async getSeoKeywords(query: SeoKeywordsQuery): Promise<SeoKeywordsResponse> {
    const [rows, paidMap] = await Promise.all([
      this.repo.querySeoKeywords({
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
        siteUrl: await this.reportingSource('GSC'),
      }),
      this.repo.findActivePaidKeywordsWithSpend(query.from, query.to),
    ]);

    const grouped = new Map<
      string,
      {
        query: string;
        page: string;
        clicks: number;
        impressions: number;
        weightedPosSum: number;
        rawPosSum: number;
        rowCount: number;
      }
    >();

    for (const r of rows) {
      const key = `${r.query.toLowerCase()}|${r.page}`;
      const existing = grouped.get(key) ?? {
        query: r.query.toLowerCase(),
        page: r.page,
        clicks: 0,
        impressions: 0,
        weightedPosSum: 0,
        rawPosSum: 0,
        rowCount: 0,
      };
      const pos = Number(r.position);
      existing.clicks += r.clicks;
      existing.impressions += r.impressions;
      existing.weightedPosSum += pos * r.impressions;
      existing.rawPosSum += pos;
      existing.rowCount += 1;
      grouped.set(key, existing);
    }

    let items: SeoKeywordItem[] = Array.from(grouped.values()).map((g) => {
      const ctr = g.impressions > 0 ? roundTo(g.clicks / g.impressions, 4) : 0;
      const avgPosition =
        g.impressions > 0
          ? roundTo(g.weightedPosSum / g.impressions, 2)
          : g.rowCount > 0
            ? roundTo(g.rawPosSum / g.rowCount, 2)
            : 0;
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
    const rowsUpserted = await this.repo.bulkUpsertSeoKeywords(body.rows, await this.reportingSource('GSC'));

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

  async syncSeoFromGsc(body: SyncGscRequest, ctx: RequestContext): Promise<IngestOrSyncCountResponse> {
    return this.trackMarketingSync('GSC', ctx, () => this.runSeoFromGsc(body, ctx));
  }

  private async runSeoFromGsc(
    body: SyncGscRequest,
    ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const cfg = this.connectionsService
      ? await this.connectionsService.resolveMarketingConfig('GSC')
      : null;
    const effectiveMode = cfg?.mode ?? this.dbMode;

    if (effectiveMode === 'DEMO') {
      const paidKeywords = await this.repo.listDistinctPaidKeywordTexts();
      const demoRows = this.marketingSources.generateDemoSeoKeywords(
        body.from,
        body.to,
        paidKeywords,
      );
      const rowsUpserted = await this.repo.bulkUpsertSeoKeywords(demoRows, 'demo:gsc');
      const isSiteOverride =
      Boolean(body.siteUrl) &&
      Boolean(cfg?.externalPropertyId) &&
      body.siteUrl !== cfg?.externalPropertyId;
    if (!isSiteOverride) {
      await this.repo.markMarketingIntegrationSynced('GSC');
    }

      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'seo.sync',
        entityType: 'ORGANIC_KEYWORDS',
        entityId: null,
        platform: 'GOOGLE',
        mode: effectiveMode,
        outcome: 'SUCCESS',
        after: { source: 'DEMO_GENERATOR', from: body.from, to: body.to, rowsUpserted },
      });

      return { source: 'DEMO_GENERATOR', rowsUpserted };
    }

    const siteUrl = body.siteUrl ?? cfg?.externalPropertyId ?? this.envConfig.GSC_SITE_URL;
    const clientId = cfg?.credentials?.clientId ?? this.envConfig.GSC_CLIENT_ID ?? this.envConfig.GOOGLE_ADS_CLIENT_ID;
    const clientSecret = cfg?.credentials?.clientSecret ?? this.envConfig.GSC_CLIENT_SECRET ?? this.envConfig.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken =
      cfg?.credentials?.refreshToken ??
      this.envConfig.GSC_REFRESH_TOKEN ??
      this.envConfig.GOOGLE_ADS_REFRESH_TOKEN;

    if (!siteUrl || !clientId || !clientSecret || !refreshToken) {
      throw new ConnectionUnavailableError(
        'Search Console API sync requires GSC Site URL and OAuth2 credentials (Client ID, Client Secret, Refresh Token with webmasters.readonly scope).',
      );
    }

    const client = this.marketingSources.createGscSource(
      { clientId, clientSecret, refreshToken, siteUrl },
      effectiveMode,
      ctx.requestId,
    );
    let rowsUpserted = 0;
    for (const day of splitDateChunks(body.from, body.to, 1)) {
      const rows = await client.fetchSearchAnalytics(day.from, day.to, siteUrl);
      rowsUpserted += await this.repo.bulkUpsertSeoKeywords(rows, siteUrl);
    }
    const isSiteOverride =
      Boolean(body.siteUrl) &&
      Boolean(cfg?.externalPropertyId) &&
      body.siteUrl !== cfg?.externalPropertyId;
    if (!isSiteOverride) {
      await this.repo.markMarketingIntegrationSynced('GSC');
    }

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'seo.sync',
      entityType: 'ORGANIC_KEYWORDS',
      entityId: siteUrl,
      platform: 'GOOGLE',
      mode: effectiveMode,
      outcome: 'SUCCESS',
      after: { source: 'GSC_API', from: body.from, to: body.to, rowsUpserted },
    });

    return { source: 'GSC_API', rowsUpserted };
  }
}
