import { randomUUID } from 'crypto';
import {
  FunnelQuery,
  FunnelStepInputRow,
  FunnelStepName,
  Ga4LandingPageInputRow,
  Ga4LandingPagesQuery,
  Ga4OverviewQuery,
  Ga4TrafficInputRow,
  MarketingProvider,
  parseMicros,
  SeoKeywordInputRow,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  FunnelStepDaily,
  Ga4LandingPageDaily,
  Ga4TrafficDaily,
  OrganicKeywordDaily,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const STEP_ORDER_MAP: Readonly<Record<FunnelStepName, number>> = {
  VISIT: 1,
  VIEW_PRODUCT: 2,
  ADD_TO_CART: 3,
  CHECKOUT: 4,
  PURCHASE: 5,
};

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export interface PaidKeywordOverlapInfo {
  readonly campaignNames: string[];
  readonly accountId: string;
  readonly campaignId: string;
  readonly keywordId: string;
  readonly currency: string;
  readonly costMicros: bigint;
}

@Injectable()
export class Phase2AnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async bulkUpsertFunnelSteps(
    rows: readonly FunnelStepInputRow[],
    propertyId = '',
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    if (rows.length === 0) return 0;

    // Deduplicate in-memory on unique key (date, step, source, device, landingPage)
    const dedup = new Map<string, FunnelStepInputRow>();
    for (const r of rows) {
      const k = `${r.date}|${r.step}|${r.source}|${r.device}|${r.landingPage}`;
      dedup.set(k, r);
    }
    const uniqueRows = Array.from(dedup.values());
    let total = 0;

    for (const batch of chunkArray(uniqueRows, 500)) {
      const values = batch.map((r) =>
        Prisma.sql`(
          ${randomUUID()},
          ${propertyId},
          ${new Date(`${r.date}T00:00:00.000Z`)}::date,
          ${r.step},
          ${STEP_ORDER_MAP[r.step]},
          ${r.source},
          ${r.device},
          ${r.landingPage},
          ${r.count}
        )`,
      );

      await db.$executeRaw`
        INSERT INTO "funnel_steps_daily"
          ("id", "propertyId", "date", "step", "stepOrder", "source", "device", "landingPage", "count")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("propertyId", "date", "step", "source", "device", "landingPage")
        DO UPDATE SET
          "stepOrder" = EXCLUDED."stepOrder",
          "count" = EXCLUDED."count"
      `;
      total += batch.length;
    }

    return total;
  }

  async queryFunnelSteps(query: FunnelQuery, propertyId = ''): Promise<FunnelStepDaily[]> {
    return this.prisma.funnelStepDaily.findMany({
      where: {
        propertyId,
        date: {
          gte: new Date(`${query.from}T00:00:00.000Z`),
          lte: new Date(`${query.to}T00:00:00.000Z`),
        },
        ...(query.source ? { source: query.source } : {}),
        ...(query.device ? { device: query.device } : {}),
        ...(query.landingPage ? { landingPage: query.landingPage } : {}),
      },
      orderBy: [{ date: 'asc' }, { stepOrder: 'asc' }],
    });
  }

  async bulkUpsertSeoKeywords(rows: readonly SeoKeywordInputRow[], siteUrl = ''): Promise<number> {
    if (rows.length === 0) return 0;

    const dedup = new Map<string, SeoKeywordInputRow>();
    for (const r of rows) {
      const k = `${r.date}|${r.query.toLowerCase()}|${r.page}`;
      dedup.set(k, { ...r, query: r.query.toLowerCase() });
    }
    const uniqueRows = Array.from(dedup.values());
    let total = 0;

    for (const batch of chunkArray(uniqueRows, 500)) {
      const values = batch.map((r) =>
        Prisma.sql`(
          ${randomUUID()},
          ${siteUrl},
          ${new Date(`${r.date}T00:00:00.000Z`)}::date,
          ${r.query},
          ${r.page},
          ${r.clicks},
          ${r.impressions},
          ${r.position}::numeric(6,2)
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "organic_keywords_daily"
          ("id", "siteUrl", "date", "query", "page", "clicks", "impressions", "position")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("siteUrl", "date", "query", "page")
        DO UPDATE SET
          "clicks" = EXCLUDED."clicks",
          "impressions" = EXCLUDED."impressions",
          "position" = EXCLUDED."position"
      `;
      total += batch.length;
    }

    return total;
  }

  async querySeoKeywords(filters: {
    from: string;
    to: string;
    q?: string;
    page?: string;
    siteUrl?: string;
  }): Promise<OrganicKeywordDaily[]> {
    return this.prisma.organicKeywordDaily.findMany({
      where: {
        siteUrl: filters.siteUrl ?? '',
        date: {
          gte: new Date(`${filters.from}T00:00:00.000Z`),
          lte: new Date(`${filters.to}T00:00:00.000Z`),
        },
        ...(filters.q ? { query: { contains: filters.q, mode: 'insensitive' } } : {}),
        ...(filters.page ? { page: { contains: filters.page, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ date: 'desc' }, { clicks: 'desc' }],
    });
  }

  async listDistinctPaidKeywordTexts(): Promise<string[]> {
    const kws = await this.prisma.keyword.findMany({
      where: { status: 'ACTIVE' },
      select: { text: true },
      distinct: ['text'],
      take: 50,
    });
    return kws.map((k) => k.text);
  }

  /**
   * Loads active Google Ads keywords + their summed spend over [from, to],
   * keyed by lowercase keyword text for SEO vs. Paid overlap analysis.
   */
  async findActivePaidKeywordsWithSpend(
    from: string,
    to: string,
    accountId?: string,
  ): Promise<Map<string, PaidKeywordOverlapInfo>> {
    let excludeDemo = false;
    if (!accountId && typeof this.prisma.adAccount?.count === 'function') {
      const nonDemoCount = await this.prisma.adAccount.count({
        where: {
          platform: 'GOOGLE',
          connection: { mode: { in: ['LIVE', 'SANDBOX'] } },
        },
      });
      excludeDemo = nonDemoCount > 0;
    }

    const keywords = await this.prisma.keyword.findMany({
      where: {
        status: 'ACTIVE',
        adGroup: {
          campaign: {
            ...(accountId ? { accountId } : {}),
            ...(excludeDemo
              ? { account: { connection: { mode: { in: ['LIVE', 'SANDBOX'] } } } }
              : {}),
          },
        },
      },
      include: {
        adGroup: {
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                accountId: true,
                account: { select: { currency: true } },
              },
            },
          },
        },
      },
    });

    if (keywords.length === 0) return new Map();

    const kwIds = keywords.map((k) => k.id);
    const metrics = await this.prisma.metricDaily.groupBy({
      by: ['entityId'],
      where: {
        platform: 'GOOGLE',
        entityType: 'KEYWORD',
        entityId: { in: kwIds },
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
      },
      _sum: { costMicros: true },
    });

    const costByKwId = new Map<string, bigint>();
    for (const m of metrics) {
      costByKwId.set(m.entityId, m._sum.costMicros ?? 0n);
    }

    const bestCostByText = new Map<string, bigint>();
    const byText = new Map<string, PaidKeywordOverlapInfo>();
    for (const kw of keywords) {
      const kwCost = costByKwId.get(kw.id) ?? 0n;
      if (kwCost <= 0n) continue;

      const normalized = kw.text.trim().toLowerCase();
      const cmp = kw.adGroup.campaign;
      const kwCurrency = cmp.account.currency;
      const existing = byText.get(normalized);
      if (existing) {
        const names = existing.campaignNames.includes(cmp.name)
          ? existing.campaignNames
          : [...existing.campaignNames, cmp.name];
        const prevBest = bestCostByText.get(normalized) ?? 0n;
        const isNewBest = kwCost > prevBest;
        if (isNewBest) {
          bestCostByText.set(normalized, kwCost);
        }
        const sameCurrency = existing.currency === kwCurrency;
        byText.set(normalized, {
          campaignNames: names,
          accountId: isNewBest ? cmp.accountId : existing.accountId,
          campaignId: isNewBest ? cmp.id : existing.campaignId,
          keywordId: isNewBest ? kw.id : existing.keywordId,
          currency: isNewBest ? kwCurrency : existing.currency,
          costMicros: sameCurrency
            ? existing.costMicros + kwCost
            : isNewBest
              ? kwCost
              : existing.costMicros,
        });
      } else {
        bestCostByText.set(normalized, kwCost);
        byText.set(normalized, {
          campaignNames: [cmp.name],
          accountId: cmp.accountId,
          campaignId: cmp.id,
          keywordId: kw.id,
          currency: kwCurrency,
          costMicros: kwCost,
        });
      }
    }

    return byText;
  }

  // ─── Full GA4 Traffic & Landing Pages ───

  async listActiveCampaignNames(): Promise<Array<{ name: string; platform: string }>> {
    const rows = await this.prisma.campaign.findMany({
      where: { status: 'ACTIVE' },
      select: { name: true, platform: true },
      orderBy: { name: 'asc' },
      take: 20,
    });
    return rows.map((r) => ({ name: r.name, platform: r.platform }));
  }

  async bulkUpsertGa4Traffic(
    rows: readonly Ga4TrafficInputRow[],
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    if (rows.length === 0) return 0;

    const dedup = new Map<string, Ga4TrafficInputRow>();
    for (const r of rows) {
      const k = `${r.propertyId}|${r.date}|${r.sessionSource}|${r.sessionMedium}|${r.sessionCampaignName}|${r.deviceCategory}`;
      const existing = dedup.get(k);
      if (existing) {
        const totalSessions = existing.sessions + r.sessions;
        const weightedBounce =
          totalSessions > 0
            ? Number(
                (
                  (existing.bounceRate * existing.sessions + r.bounceRate * r.sessions) /
                  totalSessions
                ).toFixed(4),
              )
            : existing.bounceRate;
        const weightedDuration =
          totalSessions > 0
            ? Number(
                (
                  (existing.avgSessionDurationSec * existing.sessions +
                    r.avgSessionDurationSec * r.sessions) /
                  totalSessions
                ).toFixed(2),
              )
            : existing.avgSessionDurationSec;
        dedup.set(k, {
          ...existing,
          sessions: totalSessions,
          totalUsers: existing.totalUsers + r.totalUsers,
          newUsers: existing.newUsers + r.newUsers,
          engagedSessions: existing.engagedSessions + r.engagedSessions,
          bounceRate: weightedBounce,
          avgSessionDurationSec: weightedDuration,
          eventCount: existing.eventCount + r.eventCount,
          conversions: Number((existing.conversions + r.conversions).toFixed(4)),
          purchaseRevenueMicros: (
            parseMicros(existing.purchaseRevenueMicros) + parseMicros(r.purchaseRevenueMicros)
          ).toString(),
        });
      } else {
        dedup.set(k, r);
      }
    }
    const uniqueRows = Array.from(dedup.values());
    let total = 0;

    for (const batch of chunkArray(uniqueRows, 500)) {
      const values = batch.map((r) =>
        Prisma.sql`(
          ${randomUUID()},
          ${r.propertyId},
          ${new Date(`${r.date}T00:00:00.000Z`)}::date,
          ${r.sessionSource},
          ${r.sessionMedium},
          ${r.sessionCampaignName},
          ${r.defaultChannelGroup},
          ${r.deviceCategory},
          ${r.sessions},
          ${r.totalUsers},
          ${r.newUsers},
          ${r.engagedSessions},
          ${r.bounceRate}::numeric(6,4),
          ${r.avgSessionDurationSec}::numeric(10,2),
          ${r.eventCount},
          ${r.conversions}::numeric(18,4),
          ${parseMicros(r.purchaseRevenueMicros)}::int8,
          ${r.currency},
          now()
        )`,
      );

      await db.$executeRaw`
        INSERT INTO "ga4_traffic_daily" (
          "id", "propertyId", "date", "sessionSource", "sessionMedium", "sessionCampaignName",
          "defaultChannelGroup", "deviceCategory", "sessions", "totalUsers", "newUsers",
          "engagedSessions", "bounceRate", "avgSessionDurationSec", "eventCount",
          "conversions", "purchaseRevenueMicros", "currency", "syncedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("propertyId", "date", "sessionSource", "sessionMedium", "sessionCampaignName", "deviceCategory")
        DO UPDATE SET
          "defaultChannelGroup" = EXCLUDED."defaultChannelGroup",
          "sessions" = EXCLUDED."sessions",
          "totalUsers" = EXCLUDED."totalUsers",
          "newUsers" = EXCLUDED."newUsers",
          "engagedSessions" = EXCLUDED."engagedSessions",
          "bounceRate" = EXCLUDED."bounceRate",
          "avgSessionDurationSec" = EXCLUDED."avgSessionDurationSec",
          "eventCount" = EXCLUDED."eventCount",
          "conversions" = EXCLUDED."conversions",
          "purchaseRevenueMicros" = EXCLUDED."purchaseRevenueMicros",
          "currency" = EXCLUDED."currency",
          "syncedAt" = now()
      `;
      total += batch.length;
    }

    return total;
  }

  async bulkUpsertGa4LandingPages(
    rows: readonly Ga4LandingPageInputRow[],
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    if (rows.length === 0) return 0;

    const dedup = new Map<string, Ga4LandingPageInputRow>();
    for (const r of rows) {
      const k = `${r.propertyId}|${r.date}|${r.landingPage}|${r.sessionSourceMedium}|${r.deviceCategory}`;
      dedup.set(k, r);
    }
    const uniqueRows = Array.from(dedup.values());
    let total = 0;

    for (const batch of chunkArray(uniqueRows, 500)) {
      const values = batch.map((r) =>
        Prisma.sql`(
          ${randomUUID()},
          ${r.propertyId},
          ${new Date(`${r.date}T00:00:00.000Z`)}::date,
          ${r.landingPage},
          ${r.sessionSourceMedium},
          ${r.deviceCategory},
          ${r.sessions},
          ${r.totalUsers},
          ${r.engagedSessions},
          ${r.bounceRate}::numeric(6,4),
          ${r.avgSessionDurationSec}::numeric(10,2),
          ${r.conversions}::numeric(18,4),
          ${parseMicros(r.purchaseRevenueMicros)}::int8,
          ${r.currency},
          now()
        )`,
      );

      await db.$executeRaw`
        INSERT INTO "ga4_landing_pages_daily" (
          "id", "propertyId", "date", "landingPage", "sessionSourceMedium", "deviceCategory",
          "sessions", "totalUsers", "engagedSessions", "bounceRate", "avgSessionDurationSec",
          "conversions", "purchaseRevenueMicros", "currency", "syncedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("propertyId", "date", "landingPage", "sessionSourceMedium", "deviceCategory")
        DO UPDATE SET
          "sessions" = EXCLUDED."sessions",
          "totalUsers" = EXCLUDED."totalUsers",
          "engagedSessions" = EXCLUDED."engagedSessions",
          "bounceRate" = EXCLUDED."bounceRate",
          "avgSessionDurationSec" = EXCLUDED."avgSessionDurationSec",
          "conversions" = EXCLUDED."conversions",
          "purchaseRevenueMicros" = EXCLUDED."purchaseRevenueMicros",
          "currency" = EXCLUDED."currency",
          "syncedAt" = now()
      `;
      total += batch.length;
    }

    return total;
  }

  async syncAllGa4FactsAtomically(params: {
    trafficRows: readonly Ga4TrafficInputRow[];
    landingPageRows: readonly Ga4LandingPageInputRow[];
    funnelRows: readonly FunnelStepInputRow[];
    propertyId: string;
  }): Promise<{
    trafficRowsUpserted: number;
    landingPageRowsUpserted: number;
    funnelRowsUpserted: number;
  }> {
    return this.prisma.$transaction(
      async (tx) => {
        const trafficRowsUpserted = await this.bulkUpsertGa4Traffic(params.trafficRows, tx);
        const landingPageRowsUpserted = await this.bulkUpsertGa4LandingPages(
          params.landingPageRows,
          tx,
        );
        const funnelRowsUpserted = await this.bulkUpsertFunnelSteps(
          params.funnelRows,
          params.propertyId,
          tx,
        );
        return { trafficRowsUpserted, landingPageRowsUpserted, funnelRowsUpserted };
      },
      { timeout: 30_000 },
    );
  }

  async queryGa4Traffic(
    from: string,
    to: string,
    filters?: Pick<Ga4OverviewQuery, 'channelGroup' | 'device'> & { propertyId?: string },
  ): Promise<Ga4TrafficDaily[]> {
    return this.prisma.ga4TrafficDaily.findMany({
      where: {
        ...(filters?.propertyId !== undefined ? { propertyId: filters.propertyId } : {}),
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
        ...(filters?.channelGroup ? { defaultChannelGroup: filters.channelGroup } : {}),
        ...(filters?.device ? { deviceCategory: filters.device.toLowerCase() } : {}),
      },
      orderBy: [{ date: 'asc' }, { sessions: 'desc' }],
    });
  }

  async queryGa4LandingPages(query: Ga4LandingPagesQuery, propertyId?: string): Promise<Ga4LandingPageDaily[]> {
    return this.prisma.ga4LandingPageDaily.findMany({
      where: {
        ...(propertyId !== undefined ? { propertyId } : {}),
        date: {
          gte: new Date(`${query.from}T00:00:00.000Z`),
          lte: new Date(`${query.to}T00:00:00.000Z`),
        },
        ...(query.device ? { deviceCategory: query.device.toLowerCase() } : {}),
        ...(query.sourceMedium
          ? { sessionSourceMedium: { contains: query.sourceMedium, mode: 'insensitive' } }
          : {}),
        ...(query.q
          ? {
              OR: [
                { landingPage: { contains: query.q, mode: 'insensitive' } },
                { sessionSourceMedium: { contains: query.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ sessions: 'desc' }, { date: 'desc' }],
    });
  }

  async markMarketingIntegrationSynced(provider: MarketingProvider): Promise<void> {
    await this.prisma.marketingIntegration.updateMany({
      where: { provider },
      data: { lastSyncedAt: new Date(), lastError: null },
    });
  }

  async markMarketingIntegrationSyncFailed(provider: MarketingProvider, error: string): Promise<void> {
    await this.prisma.marketingIntegration.updateMany({
      where: { provider },
      data: { lastError: error },
    });
  }
}
