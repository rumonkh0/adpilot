import { randomUUID } from 'crypto';
import { Platform, SyncJobType, SyncRunsQuery, SyncStatusType } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  AdAccount,
  Connection,
  Prisma,
  SyncCursor,
  SyncJob,
  SyncRun,
  SyncStatus,
} from '@prisma/client';
import { InvalidStateError } from '../../common/errors/adpilot.error';
import {
  AccountStructure,
  AdAccountDomain,
  AnnotationDomain,
  AuctionInsightRow,
  BreakdownRow,
  CustomerDomain,
  MetricRow,
  OrderDomain,
  ProductDomain,
  QualityRow,
  SearchTermRow,
} from '../../domain';
import { PrismaService } from '../../prisma/prisma.service';

export interface AccountEntityIdMaps {
  readonly accountId: string;
  readonly accountExternalId: string;
  readonly campaigns: Map<string, string>;
  readonly adGroups: Map<string, string>;
  readonly creatives: Map<string, string>;
  readonly ads: Map<string, string>;
  readonly keywords: Map<string, string>;
}

const DEFAULT_BATCH_SIZE = 1000;

function hashToInt32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export function resolveMetricEntityId(
  maps: AccountEntityIdMaps,
  row: Pick<MetricRow, 'entityType' | 'entityExternalId'>,
): string | undefined {
  switch (row.entityType) {
    case 'ACCOUNT': return maps.accountId;
    case 'CAMPAIGN': return maps.campaigns.get(row.entityExternalId);
    case 'AD_GROUP': return maps.adGroups.get(row.entityExternalId);
    case 'AD': return maps.ads.get(row.entityExternalId);
    case 'KEYWORD': return maps.keywords.get(row.entityExternalId);
  }
}

@Injectable()
export class SyncRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findConnectionById(connectionId: string): Promise<Connection | null> {
    return this.prisma.connection.findUnique({ where: { id: connectionId } });
  }

  async listConnections(): Promise<Connection[]> {
    return this.prisma.connection.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async findAccountsByConnection(connectionId: string): Promise<AdAccount[]> {
    return this.prisma.adAccount.findMany({
      where: { connectionId },
      orderBy: { externalId: 'asc' },
    });
  }

  async ensureDemoConnection(platform: Platform, label: string): Promise<Connection> {
    return this.prisma.connection.upsert({
      where: { platform_label: { platform, label } },
      update: { status: 'HEALTHY' },
      create: {
        platform,
        mode: 'DEMO',
        label,
        status: 'HEALTHY',
        accessLevel: 'DEMO',
        grantedScopes:
          platform === 'GOOGLE'
            ? ['https://www.googleapis.com/auth/adwords']
            : ['ads_read', 'ads_management', 'business_management'],
        lastCheckedAt: new Date(),
      },
    });
  }

  async ensureGlobalGuardrailPolicy(
    maxDailyBudgetMicros: bigint,
    maxChangePct: number,
  ): Promise<void> {
    const existing = await this.prisma.guardrailPolicy.findFirst({
      where: { scope: 'GLOBAL', platform: null, accountId: null },
    });
    if (!existing) {
      await this.prisma.guardrailPolicy.create({
        data: {
          scope: 'GLOBAL',
          platform: null,
          accountId: null,
          currency: 'USD',
          maxDailyBudgetMicros,
          maxChangePct,
          requireApproval: true,
          requireActivateConfirm: true,
          enabled: true,
        },
      });
    }

    const defaultRates = [
      { fromCurrency: 'USD', toCurrency: 'BDT', rateMicros: 120_000_000n },
      { fromCurrency: 'BDT', toCurrency: 'USD', rateMicros: 8_333n },
    ];
    for (const pair of defaultRates) {
      await this.prisma.exchangeRate.upsert({
        where: {
          fromCurrency_toCurrency: {
            fromCurrency: pair.fromCurrency,
            toCurrency: pair.toCurrency,
          },
        },
        update: {},
        create: pair,
      });
    }
  }

  /**
   * Acquires a PostgreSQL transaction-scoped advisory lock on (connectionId, job),
   * verifies no other SyncRun is currently RUNNING for that pair, and inserts a new RUNNING SyncRun.
   */
  async startSyncRun(params: {
    connectionId: string;
    platform: Platform;
    job: SyncJobType;
    dateFrom?: string | null;
    dateTo?: string | null;
  }): Promise<SyncRun> {
    const lockKey1 = hashToInt32(params.connectionId);
    const lockKey2 = hashToInt32(params.job);
    const staleThreshold = new Date(Date.now() - 60 * 60 * 1000);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey1}::int4, ${lockKey2}::int4)`;

      await tx.syncRun.updateMany({
        where: {
          connectionId: params.connectionId,
          job: params.job as SyncJob,
          status: SyncStatus.RUNNING,
          startedAt: { lt: staleThreshold },
        },
        data: {
          status: SyncStatus.FAILED,
          finishedAt: new Date(),
          error: 'Abandoned run marked FAILED after stale timeout.',
        },
      });

      const running = await tx.syncRun.findFirst({
        where: {
          connectionId: params.connectionId,
          job: params.job as SyncJob,
          status: SyncStatus.RUNNING,
          startedAt: { gte: staleThreshold },
        },
      });

      if (running) {
        throw new InvalidStateError(
          `Sync job ${params.job} is already running for connection ${params.connectionId}.`,
          { connectionId: params.connectionId, job: params.job, activeRunId: running.id },
        );
      }

      return tx.syncRun.create({
        data: {
          connectionId: params.connectionId,
          platform: params.platform,
          job: params.job as SyncJob,
          status: SyncStatus.RUNNING,
          dateFrom: params.dateFrom ? new Date(`${params.dateFrom}T00:00:00.000Z`) : null,
          dateTo: params.dateTo ? new Date(`${params.dateTo}T00:00:00.000Z`) : null,
          rowsUpserted: 0,
          attempts: 1,
        },
      });
    });
  }

  async finishSyncRun(params: {
    runId: string;
    status: SyncStatusType;
    rowsUpserted: number;
    durationMs: number;
    error?: string | null;
  }): Promise<SyncRun> {
    return this.prisma.syncRun.update({
      where: { id: params.runId },
      data: {
        status: params.status as SyncStatus,
        rowsUpserted: params.rowsUpserted,
        durationMs: params.durationMs,
        error: params.error ?? null,
        finishedAt: new Date(),
      },
    });
  }

  async getSyncCursor(connectionId: string, job: SyncJobType): Promise<SyncCursor | null> {
    return this.prisma.syncCursor.findUnique({
      where: {
        connectionId_job: {
          connectionId,
          job: job as SyncJob,
        },
      },
    });
  }

  async advanceSyncCursor(
    connectionId: string,
    job: SyncJobType,
    lastSuccessfulDate: string,
  ): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO "sync_cursors" ("id", "connectionId", "job", "lastSuccessfulDate", "updatedAt")
      VALUES (${randomUUID()}, ${connectionId}, ${job}::"SyncJob", ${lastSuccessfulDate}::date, now())
      ON CONFLICT ("connectionId", "job") DO UPDATE
      SET "lastSuccessfulDate" = EXCLUDED."lastSuccessfulDate", "updatedAt" = now()
      WHERE "sync_cursors"."lastSuccessfulDate" < EXCLUDED."lastSuccessfulDate"
    `;
  }

  async listSyncRuns(query: SyncRunsQuery): Promise<{ items: SyncRun[]; nextCursor: string | null }> {
    const where: Prisma.SyncRunWhereInput = {};
    if (query.connectionId) where.connectionId = query.connectionId;
    if (query.job) where.job = query.job as SyncJob;
    if (query.status) where.status = query.status as SyncStatus;

    const take = query.limit + 1;
    const rows = await this.prisma.syncRun.findMany({
      where,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore && items.length > 0 ? (items[items.length - 1]?.id ?? null) : null;

    return { items, nextCursor };
  }

  async listSyncCursors(connectionId?: string): Promise<SyncCursor[]> {
    return this.prisma.syncCursor.findMany({
      where: connectionId ? { connectionId } : undefined,
      orderBy: [{ connectionId: 'asc' }, { job: 'asc' }],
    });
  }

  async upsertAccounts(
    connectionId: string,
    accounts: readonly AdAccountDomain[],
  ): Promise<AdAccount[]> {
    return this.prisma.$transaction(async (tx) => {
      const results: AdAccount[] = [];
      for (const acc of accounts) {
        const saved = await tx.adAccount.upsert({
          where: {
            platform_externalId: {
              platform: acc.platform,
              externalId: acc.externalId,
            },
          },
          update: {
            name: acc.name,
            currency: acc.currency,
            timezone: acc.timezone,
            status: acc.status,
            managerId: acc.managerId ?? null,
          },
          create: {
            connectionId,
            platform: acc.platform,
            externalId: acc.externalId,
            name: acc.name,
            currency: acc.currency,
            timezone: acc.timezone,
            status: acc.status,
            managerId: acc.managerId ?? null,
          },
        });
        if (saved.connectionId !== connectionId) {
          throw new InvalidStateError(
            `Ad account ${acc.externalId} already belongs to another ${acc.platform} connection.`,
            { connectionId, existingConnectionId: saved.connectionId },
          );
        }
        results.push(saved);
      }
      return results;
    });
  }

  async upsertAccountStructure(
    accountId: string,
    structure: AccountStructure,
  ): Promise<{ maps: AccountEntityIdMaps; rowsUpserted: number }> {
    let rowsUpserted = 0;

    const campaignMap = new Map<string, string>();
    for (const cmp of structure.campaigns) {
      const schedule = cmp.adSchedule === undefined
        ? {}
        : { adSchedule: cmp.adSchedule?.map((window) => ({ ...window })) ?? Prisma.JsonNull };
      const saved = await this.prisma.campaign.upsert({
        where: {
          accountId_externalId: { accountId, externalId: cmp.externalId },
        },
        update: {
          name: cmp.name,
          objective: cmp.objective ?? null,
          channelType: cmp.channelType ?? null,
          status: cmp.status,
          ...schedule,
          dailyBudgetMicros: cmp.dailyBudgetMicros ?? null,
          lifetimeBudgetMicros: cmp.lifetimeBudgetMicros ?? null,
          biddingStrategy: cmp.biddingStrategy ?? null,
          startDate: cmp.startDate ? new Date(`${cmp.startDate}T00:00:00.000Z`) : null,
          endDate: cmp.endDate ? new Date(`${cmp.endDate}T00:00:00.000Z`) : null,
          raw: cmp.raw ? (cmp.raw as Prisma.InputJsonValue) : Prisma.JsonNull,
        },
        create: {
          accountId,
          platform: cmp.platform,
          externalId: cmp.externalId,
          name: cmp.name,
          objective: cmp.objective ?? null,
          channelType: cmp.channelType ?? null,
          status: cmp.status,
          ...schedule,
          dailyBudgetMicros: cmp.dailyBudgetMicros ?? null,
          lifetimeBudgetMicros: cmp.lifetimeBudgetMicros ?? null,
          biddingStrategy: cmp.biddingStrategy ?? null,
          startDate: cmp.startDate ? new Date(`${cmp.startDate}T00:00:00.000Z`) : null,
          endDate: cmp.endDate ? new Date(`${cmp.endDate}T00:00:00.000Z`) : null,
          raw: cmp.raw ? (cmp.raw as Prisma.InputJsonValue) : Prisma.JsonNull,
        },
      });
      campaignMap.set(cmp.externalId, saved.id);
      rowsUpserted += 1;
    }

    const adGroupMap = new Map<string, string>();
    for (const ag of structure.adGroups) {
      const campaignId = campaignMap.get(ag.campaignExternalId);
      if (!campaignId) continue;
      const saved = await this.prisma.adGroup.upsert({
        where: {
          campaignId_externalId: { campaignId, externalId: ag.externalId },
        },
        update: {
          name: ag.name,
          status: ag.status,
          targeting: ag.targeting ? (ag.targeting as Prisma.InputJsonValue) : Prisma.JsonNull,
          dailyBudgetMicros: ag.dailyBudgetMicros ?? null,
          lifetimeBudgetMicros: ag.lifetimeBudgetMicros ?? null,
          bidAmountMicros: ag.bidAmountMicros ?? null,
          learningStatus: ag.learningStatus ?? null,
        },
        create: {
          campaignId,
          platform: ag.platform,
          externalId: ag.externalId,
          name: ag.name,
          status: ag.status,
          targeting: ag.targeting ? (ag.targeting as Prisma.InputJsonValue) : Prisma.JsonNull,
          dailyBudgetMicros: ag.dailyBudgetMicros ?? null,
          lifetimeBudgetMicros: ag.lifetimeBudgetMicros ?? null,
          bidAmountMicros: ag.bidAmountMicros ?? null,
          learningStatus: ag.learningStatus ?? null,
        },
      });
      adGroupMap.set(ag.externalId, saved.id);
      rowsUpserted += 1;
    }

    // Creatives: match by (accountId, externalId) manually since externalId is nullable in schema
    const existingCreatives = await this.prisma.creative.findMany({
      where: { accountId, externalId: { not: null } },
      select: { id: true, externalId: true },
    });
    const creativeMap = new Map<string, string>();
    for (const c of existingCreatives) {
      if (c.externalId) creativeMap.set(c.externalId, c.id);
    }

    for (const cr of structure.creatives) {
      const existingId = creativeMap.get(cr.externalId);
      if (existingId) {
        await this.prisma.creative.update({
          where: { id: existingId },
          data: {
            type: cr.type,
            name: cr.name,
            headline: cr.headline ?? null,
            body: cr.body ?? null,
            callToAction: cr.callToAction ?? null,
            landingUrl: cr.landingUrl ?? null,
            mediaUrl: cr.mediaUrl ?? null,
            thumbnailUrl: cr.thumbnailUrl ?? null,
            assets: cr.assets ? (cr.assets as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
      } else {
        const created = await this.prisma.creative.create({
          data: {
            accountId,
            platform: cr.platform,
            externalId: cr.externalId,
            type: cr.type,
            name: cr.name,
            headline: cr.headline ?? null,
            body: cr.body ?? null,
            callToAction: cr.callToAction ?? null,
            landingUrl: cr.landingUrl ?? null,
            mediaUrl: cr.mediaUrl ?? null,
            thumbnailUrl: cr.thumbnailUrl ?? null,
            assets: cr.assets ? (cr.assets as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
        creativeMap.set(cr.externalId, created.id);
      }
      rowsUpserted += 1;
    }

    const adMap = new Map<string, string>();
    for (const ad of structure.ads) {
      const adGroupId = adGroupMap.get(ad.adGroupExternalId);
      if (!adGroupId) continue;
      const creativeId = ad.creativeExternalId ? (creativeMap.get(ad.creativeExternalId) ?? null) : null;
      const saved = await this.prisma.ad.upsert({
        where: {
          adGroupId_externalId: { adGroupId, externalId: ad.externalId },
        },
        update: {
          creativeId,
          name: ad.name,
          status: ad.status,
          // Structure reports can omit fields owned by the separate quality sync.
          qualityRanking: ad.qualityRanking ?? undefined,
          engagementRanking: ad.engagementRanking ?? undefined,
          conversionRanking: ad.conversionRanking ?? undefined,
          disapprovalReason: ad.disapprovalReason ?? null,
        },
        create: {
          adGroupId,
          creativeId,
          platform: ad.platform,
          externalId: ad.externalId,
          name: ad.name,
          status: ad.status,
          qualityRanking: ad.qualityRanking ?? null,
          engagementRanking: ad.engagementRanking ?? null,
          conversionRanking: ad.conversionRanking ?? null,
          disapprovalReason: ad.disapprovalReason ?? null,
        },
      });
      adMap.set(ad.externalId, saved.id);
      rowsUpserted += 1;
    }

    const keywordMap = new Map<string, string>();
    for (const kw of structure.keywords) {
      const adGroupId = adGroupMap.get(kw.adGroupExternalId);
      if (!adGroupId) continue;
      const saved = await this.prisma.keyword.upsert({
        where: {
          adGroupId_externalId: { adGroupId, externalId: kw.externalId },
        },
        update: {
          text: kw.text,
          matchType: kw.matchType,
          status: kw.status,
          qualityScore: kw.qualityScore ?? null,
          expectedCtr: kw.expectedCtr ?? null,
          adRelevance: kw.adRelevance ?? null,
          landingPageExperience: kw.landingPageExperience ?? null,
          avgCpcMicros: kw.avgCpcMicros ?? null,
        },
        create: {
          adGroupId,
          externalId: kw.externalId,
          text: kw.text,
          matchType: kw.matchType,
          status: kw.status,
          qualityScore: kw.qualityScore ?? null,
          expectedCtr: kw.expectedCtr ?? null,
          adRelevance: kw.adRelevance ?? null,
          landingPageExperience: kw.landingPageExperience ?? null,
          avgCpcMicros: kw.avgCpcMicros ?? null,
        },
      });
      keywordMap.set(kw.externalId, saved.id);
      rowsUpserted += 1;
    }

    for (const neg of structure.negativeKeywords) {
      const campaignId = campaignMap.get(neg.campaignExternalId);
      if (!campaignId) continue;
      await this.prisma.negativeKeyword.upsert({
        where: {
          campaignId_text_matchType: {
            campaignId,
            text: neg.text,
            matchType: neg.matchType,
          },
        },
        update: {
          externalId: neg.externalId,
          source: neg.source,
        },
        create: {
          campaignId,
          externalId: neg.externalId,
          text: neg.text,
          matchType: neg.matchType,
          source: neg.source,
        },
      });
      rowsUpserted += 1;
    }

    return {
      maps: {
        accountId,
        accountExternalId: structure.account.externalId,
        campaigns: campaignMap,
        adGroups: adGroupMap,
        creatives: creativeMap,
        ads: adMap,
        keywords: keywordMap,
      },
      rowsUpserted,
    };
  }

  async loadEntityIdMaps(account: AdAccount): Promise<AccountEntityIdMaps> {
    const campaigns = await this.prisma.campaign.findMany({
      where: { accountId: account.id },
      select: { id: true, externalId: true },
    });
    const campaignIds = campaigns.map((c) => c.id);

    const adGroups = await this.prisma.adGroup.findMany({
      where: { campaignId: { in: campaignIds } },
      select: { id: true, externalId: true },
    });
    const adGroupIds = adGroups.map((g) => g.id);

    const [creatives, ads, keywords] = await Promise.all([
      this.prisma.creative.findMany({
        where: { accountId: account.id, externalId: { not: null } },
        select: { id: true, externalId: true },
      }),
      this.prisma.ad.findMany({
        where: { adGroupId: { in: adGroupIds } },
        select: { id: true, externalId: true },
      }),
      this.prisma.keyword.findMany({
        where: { adGroupId: { in: adGroupIds } },
        select: { id: true, externalId: true },
      }),
    ]);

    return {
      accountId: account.id,
      accountExternalId: account.externalId,
      campaigns: new Map(campaigns.map((c) => [c.externalId, c.id])),
      adGroups: new Map(adGroups.map((g) => [g.externalId, g.id])),
      creatives: new Map(
        creatives.filter((c): c is { id: string; externalId: string } => c.externalId !== null).map((c) => [c.externalId, c.id]),
      ),
      ads: new Map(ads.map((a) => [a.externalId, a.id])),
      keywords: new Map(keywords.map((k) => [k.externalId, k.id])),
    };
  }

  /**
   * Bulk idempotent upsert into metrics_daily using batched raw SQL INSERT ... ON CONFLICT DO UPDATE.
   * Batch size: 1,000 rows per statement (docs/ARCHITECTURE.md §10).
   */
  async bulkUpsertMetricsDaily(
    maps: AccountEntityIdMaps,
    rows: readonly MetricRow[],
    batchSize = DEFAULT_BATCH_SIZE,
  ): Promise<number> {
    const resolvedByKey = new Map<
      string,
      {
        id: string;
        accountId: string;
        platform: Platform;
        entityType: MetricRow['entityType'];
        entityId: string;
        campaignId: string | null;
        date: string;
        currency: string;
        impressions: number;
        clicks: number;
        costMicros: bigint;
        conversions: string;
        conversionValueMicros: bigint;
        reach: number | null;
        frequency: string | null;
        videoViews3s: number | null;
        thruPlays: number | null;
        videoP25: number | null;
        videoP50: number | null;
        videoP75: number | null;
        videoP100: number | null;
        impressionShare: string | null;
        lostIsBudget: string | null;
        lostIsRank: string | null;
      }
    >();

    for (const row of rows) {
      const entityId = resolveMetricEntityId(maps, row);
      if (!entityId) continue;

      const campaignId = row.campaignExternalId
        ? (maps.campaigns.get(row.campaignExternalId) ?? null)
        : row.entityType === 'CAMPAIGN'
          ? entityId
          : null;

      const dedupeKey = `${row.platform}|${row.entityType}|${entityId}|${row.date}`;
      resolvedByKey.set(dedupeKey, {
        id: randomUUID(),
        accountId: maps.accountId,
        platform: row.platform,
        entityType: row.entityType,
        entityId,
        campaignId,
        date: row.date,
        currency: row.currency,
        impressions: row.impressions,
        clicks: row.clicks,
        costMicros: row.costMicros,
        conversions: row.conversions,
        conversionValueMicros: row.conversionValueMicros,
        reach: row.reach ?? null,
        frequency: row.frequency ?? null,
        videoViews3s: row.videoViews3s ?? null,
        thruPlays: row.thruPlays ?? null,
        videoP25: row.videoP25 ?? null,
        videoP50: row.videoP50 ?? null,
        videoP75: row.videoP75 ?? null,
        videoP100: row.videoP100 ?? null,
        impressionShare: row.impressionShare ?? null,
        lostIsBudget: row.lostIsBudget ?? null,
        lostIsRank: row.lostIsRank ?? null,
      });
    }

    const resolved = Array.from(resolvedByKey.values());

    for (const batch of chunkArray(resolved, batchSize)) {
      const values = batch.map(
        (r) => Prisma.sql`(
          ${r.id}, ${r.accountId}, ${r.platform}::"Platform", ${r.entityType}::"EntityType",
          ${r.entityId}, ${r.campaignId}, ${r.date}::date, ${r.currency},
          ${r.impressions}::int4, ${r.clicks}::int4, ${r.costMicros}::int8,
          ${r.conversions}::numeric(18,4), ${r.conversionValueMicros}::int8,
          ${r.reach}::int4, ${r.frequency}::numeric(8,4),
          ${r.videoViews3s}::int4, ${r.thruPlays}::int4,
          ${r.videoP25}::int4, ${r.videoP50}::int4, ${r.videoP75}::int4, ${r.videoP100}::int4,
          ${r.impressionShare}::numeric(6,4), ${r.lostIsBudget}::numeric(6,4), ${r.lostIsRank}::numeric(6,4),
          now()
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "metrics_daily" (
          "id", "accountId", "platform", "entityType", "entityId", "campaignId",
          "date", "currency", "impressions", "clicks", "costMicros",
          "conversions", "conversionValueMicros",
          "reach", "frequency", "videoViews3s", "thruPlays",
          "videoP25", "videoP50", "videoP75", "videoP100",
          "impressionShare", "lostIsBudget", "lostIsRank", "syncedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("platform", "entityType", "entityId", "date")
        DO UPDATE SET
          "campaignId" = EXCLUDED."campaignId",
          "currency" = EXCLUDED."currency",
          "impressions" = EXCLUDED."impressions",
          "clicks" = EXCLUDED."clicks",
          "costMicros" = EXCLUDED."costMicros",
          "conversions" = EXCLUDED."conversions",
          "conversionValueMicros" = EXCLUDED."conversionValueMicros",
          "reach" = EXCLUDED."reach",
          "frequency" = EXCLUDED."frequency",
          "videoViews3s" = EXCLUDED."videoViews3s",
          "thruPlays" = EXCLUDED."thruPlays",
          "videoP25" = EXCLUDED."videoP25",
          "videoP50" = EXCLUDED."videoP50",
          "videoP75" = EXCLUDED."videoP75",
          "videoP100" = EXCLUDED."videoP100",
          "impressionShare" = EXCLUDED."impressionShare",
          "lostIsBudget" = EXCLUDED."lostIsBudget",
          "lostIsRank" = EXCLUDED."lostIsRank",
          "syncedAt" = now()
      `;
    }

    return resolved.length;
  }

  async bulkUpsertMetricsBreakdown(
    maps: AccountEntityIdMaps,
    rows: readonly BreakdownRow[],
    batchSize = DEFAULT_BATCH_SIZE,
  ): Promise<number> {
    const resolvedByKey = new Map<
      string,
      {
        id: string;
        accountId: string;
        platform: Platform;
        entityType: BreakdownRow['entityType'];
        entityId: string;
        campaignId: string | null;
        date: string;
        breakdownType: BreakdownRow['breakdownType'];
        breakdownValue: string;
        impressions: number;
        clicks: number;
        costMicros: bigint;
        conversions: string;
        conversionValueMicros: bigint;
      }
    >();

    for (const row of rows) {
      const entityId = resolveMetricEntityId(maps, row);
      if (!entityId) continue;

      const campaignId = row.campaignExternalId
        ? (maps.campaigns.get(row.campaignExternalId) ?? null)
        : row.entityType === 'CAMPAIGN'
          ? entityId
          : null;

      const dedupeKey = `${row.platform}|${row.entityType}|${entityId}|${row.date}|${row.breakdownType}|${row.breakdownValue}`;
      resolvedByKey.set(dedupeKey, {
        id: randomUUID(),
        accountId: maps.accountId,
        platform: row.platform,
        entityType: row.entityType,
        entityId,
        campaignId,
        date: row.date,
        breakdownType: row.breakdownType,
        breakdownValue: row.breakdownValue,
        impressions: row.impressions,
        clicks: row.clicks,
        costMicros: row.costMicros,
        conversions: row.conversions,
        conversionValueMicros: row.conversionValueMicros,
      });
    }

    const resolved = Array.from(resolvedByKey.values());

    for (const batch of chunkArray(resolved, batchSize)) {
      const values = batch.map(
        (r) => Prisma.sql`(
          ${r.id}, ${r.accountId}, ${r.platform}::"Platform", ${r.entityType}::"EntityType",
          ${r.entityId}, ${r.campaignId}, ${r.date}::date,
          ${r.breakdownType}::"BreakdownType", ${r.breakdownValue},
          ${r.impressions}::int4, ${r.clicks}::int4, ${r.costMicros}::int8,
          ${r.conversions}::numeric(18,4), ${r.conversionValueMicros}::int8, now()
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "metrics_breakdown" (
          "id", "accountId", "platform", "entityType", "entityId", "campaignId",
          "date", "breakdownType", "breakdownValue",
          "impressions", "clicks", "costMicros", "conversions", "conversionValueMicros", "syncedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("platform", "entityType", "entityId", "date", "breakdownType", "breakdownValue")
        DO UPDATE SET
          "campaignId" = EXCLUDED."campaignId",
          "impressions" = EXCLUDED."impressions",
          "clicks" = EXCLUDED."clicks",
          "costMicros" = EXCLUDED."costMicros",
          "conversions" = EXCLUDED."conversions",
          "conversionValueMicros" = EXCLUDED."conversionValueMicros",
          "syncedAt" = now()
      `;
    }

    return resolved.length;
  }

  async bulkUpsertSearchTerms(
    maps: AccountEntityIdMaps,
    rows: readonly SearchTermRow[],
    batchSize = DEFAULT_BATCH_SIZE,
  ): Promise<number> {
    const resolved: Array<{
      id: string;
      campaignId: string;
      adGroupId: string;
      date: string;
      term: string;
      matchType: string;
      impressions: number;
      clicks: number;
      costMicros: bigint;
      conversions: string;
      conversionValueMicros: bigint;
    }> = [];

    for (const row of rows) {
      const campaignId = maps.campaigns.get(row.campaignExternalId);
      const adGroupId = maps.adGroups.get(row.adGroupExternalId);
      if (!campaignId || !adGroupId) continue;

      resolved.push({
        id: randomUUID(),
        campaignId,
        adGroupId,
        date: row.date,
        term: row.term,
        matchType: row.matchType,
        impressions: row.impressions,
        clicks: row.clicks,
        costMicros: row.costMicros,
        conversions: row.conversions,
        conversionValueMicros: row.conversionValueMicros,
      });
    }

    for (const batch of chunkArray(resolved, batchSize)) {
      const values = batch.map(
        (r) => Prisma.sql`(
          ${r.id}, ${r.campaignId}, ${r.adGroupId}, ${r.date}::date,
          ${r.term}, ${r.matchType},
          ${r.impressions}::int4, ${r.clicks}::int4, ${r.costMicros}::int8,
          ${r.conversions}::numeric(18,4), ${r.conversionValueMicros}::int8, now()
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "search_terms" (
          "id", "campaignId", "adGroupId", "date", "term", "matchType",
          "impressions", "clicks", "costMicros", "conversions", "conversionValueMicros", "syncedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("adGroupId", "term", "matchType", "date")
        DO UPDATE SET
          "impressions" = EXCLUDED."impressions",
          "clicks" = EXCLUDED."clicks",
          "costMicros" = EXCLUDED."costMicros",
          "conversions" = EXCLUDED."conversions",
          "conversionValueMicros" = EXCLUDED."conversionValueMicros",
          "syncedAt" = now()
      `;
    }

    return resolved.length;
  }

  async bulkUpsertAuctionInsights(
    maps: AccountEntityIdMaps,
    rows: readonly AuctionInsightRow[],
    batchSize = DEFAULT_BATCH_SIZE,
  ): Promise<number> {
    const resolved: Array<{
      id: string;
      campaignId: string;
      date: string;
      competitorDomain: string;
      impressionShare: string;
      overlapRate: string;
      outrankingShare: string;
    }> = [];

    for (const row of rows) {
      const campaignId = maps.campaigns.get(row.campaignExternalId);
      if (!campaignId) continue;

      resolved.push({
        id: randomUUID(),
        campaignId,
        date: row.date,
        competitorDomain: row.competitorDomain,
        impressionShare: row.impressionShare,
        overlapRate: row.overlapRate,
        outrankingShare: row.outrankingShare,
      });
    }

    for (const batch of chunkArray(resolved, batchSize)) {
      const values = batch.map(
        (r) => Prisma.sql`(
          ${r.id}, ${r.campaignId}, ${r.date}::date, ${r.competitorDomain},
          ${r.impressionShare}::numeric(6,4), ${r.overlapRate}::numeric(6,4), ${r.outrankingShare}::numeric(6,4)
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "auction_insights" (
          "id", "campaignId", "date", "competitorDomain",
          "impressionShare", "overlapRate", "outrankingShare"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("campaignId", "date", "competitorDomain")
        DO UPDATE SET
          "impressionShare" = EXCLUDED."impressionShare",
          "overlapRate" = EXCLUDED."overlapRate",
          "outrankingShare" = EXCLUDED."outrankingShare"
      `;
    }

    return resolved.length;
  }

  async bulkUpdateQuality(maps: AccountEntityIdMaps, rows: readonly QualityRow[]): Promise<number> {
    let updated = 0;
    for (const row of rows) {
      if (row.entityType === 'KEYWORD') {
        const kwId = maps.keywords.get(row.entityExternalId);
        if (!kwId) continue;
        await this.prisma.keyword.update({
          where: { id: kwId },
          data: {
            qualityScore: row.qualityScore ?? null,
            expectedCtr: row.expectedCtr ?? null,
            adRelevance: row.adRelevance ?? null,
            landingPageExperience: row.landingPageExperience ?? null,
          },
        });
        updated += 1;
      } else if (row.entityType === 'AD') {
        const adId = maps.ads.get(row.entityExternalId);
        if (!adId) continue;
        await this.prisma.ad.update({
          where: { id: adId },
          data: {
            qualityRanking: row.qualityRanking ?? null,
            engagementRanking: row.engagementRanking ?? null,
            conversionRanking: row.conversionRanking ?? null,
          },
        });
        updated += 1;
      }
    }
    return updated;
  }

  /**
   * Idempotently bulk-upserts first-party products, customers, orders, line items, touchpoints, and annotations for DEMO mode.
   */
  async bulkUpsertBusinessData(
    customers: readonly CustomerDomain[],
    orders: readonly OrderDomain[],
    annotations: readonly AnnotationDomain[],
    products: readonly ProductDomain[] = [],
    batchSize = DEFAULT_BATCH_SIZE,
  ): Promise<{ customers: number; orders: number; touchpoints: number; annotations: number }> {
    if (products.length > 0) {
      const productValues = products.map(
        (p) => Prisma.sql`(
          ${randomUUID()}, ${p.sku}, ${p.name}, ${p.currency},
          ${p.priceMicros}::int8, ${p.unitCogsMicros}::int8,
          ${p.stockQuantity ?? 100}::int4, ${p.category ?? null}, ${p.isActive}::boolean,
          NOW(), NOW()
        )`,
      );
      await this.prisma.$executeRaw`
        INSERT INTO "products" (
          "id", "sku", "name", "currency", "priceMicros", "unitCogsMicros",
          "stockQuantity", "category", "isActive", "createdAt", "updatedAt"
        )
        VALUES ${Prisma.join(productValues)}
        ON CONFLICT ("sku")
        DO UPDATE SET
          "name" = EXCLUDED."name",
          "currency" = EXCLUDED."currency",
          "priceMicros" = EXCLUDED."priceMicros",
          "unitCogsMicros" = EXCLUDED."unitCogsMicros",
          "category" = COALESCE(EXCLUDED."category", "products"."category"),
          "isActive" = EXCLUDED."isActive",
          "updatedAt" = NOW()
      `;
    }

    const dbProducts = await this.prisma.product.findMany({
      select: { id: true, sku: true },
      orderBy: { sku: 'asc' },
    });
    const productIdMap = new Map(dbProducts.map((p) => [p.sku, p.id]));

    const dbAds = await this.prisma.ad.findMany({
      select: { id: true, externalId: true },
      orderBy: { externalId: 'asc' },
    });
    const adMap = new Map(dbAds.map((a) => [a.externalId, a.id]));

    // Seed initial ad_product_links for ads that have no links yet (preserving user/test edits)
    if (dbProducts.length > 0 && dbAds.length > 0) {
      const existingLinkedAds = await this.prisma.adProductLink.findMany({
        select: { adId: true },
        distinct: ['adId'],
      });
      const linkedAdSet = new Set(existingLinkedAds.map((l) => l.adId));
      const ssdProduct = dbProducts.find((p) => p.sku === 'GB-SSD-001');
      const linkValues: Prisma.Sql[] = [];
      for (let ai = 0; ai < dbAds.length; ai += 1) {
        const ad = dbAds[ai]!;
        if (linkedAdSet.has(ad.id)) continue;
        const targetProduct =
          ad.externalId.startsWith('meta-ad-05-') && ssdProduct
            ? ssdProduct
            : dbProducts[ai % dbProducts.length]!;
        linkValues.push(
          Prisma.sql`(
            ${randomUUID()}, ${ad.id}, ${targetProduct.id}, ${targetProduct.sku}, true, false, NOW(), NOW()
          )`,
        );
      }
      if (linkValues.length > 0) {
        await this.prisma.$executeRaw`
          INSERT INTO "ad_product_links" (
            "id", "adId", "productId", "sku", "isPrimary", "autoPausedByStock", "createdAt", "updatedAt"
          )
          VALUES ${Prisma.join(linkValues)}
          ON CONFLICT ("adId", "productId") DO NOTHING
        `;
      }
    }
    for (const batch of chunkArray(customers, batchSize)) {
      const values = batch.map(
        (c) => Prisma.sql`(
          ${randomUUID()}, ${c.externalId}, ${c.firstOrderAt}::timestamptz,
          ${c.acquisitionChannel}, ${c.country}
        )`,
      );

      await this.prisma.$executeRaw`
        INSERT INTO "customers" ("id", "externalId", "firstOrderAt", "acquisitionChannel", "country")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("externalId")
        DO UPDATE SET
          "firstOrderAt" = EXCLUDED."firstOrderAt",
          "acquisitionChannel" = EXCLUDED."acquisitionChannel",
          "country" = EXCLUDED."country"
      `;
    }

    const dbCustomers = await this.prisma.customer.findMany({
      select: { id: true, externalId: true },
    });
    const customerMap = new Map(dbCustomers.map((c) => [c.externalId, c.id]));

    const dbCampaigns = await this.prisma.campaign.findMany({
      select: { id: true, externalId: true },
    });
    const campaignMap = new Map(dbCampaigns.map((c) => [c.externalId, c.id]));

    let ordersUpserted = 0;
    let touchpointsUpserted = 0;

    for (const batch of chunkArray(orders, batchSize)) {
      const orderValues: Prisma.Sql[] = [];
      const orderExternalIds: string[] = [];

      for (const o of batch) {
        const customerId = customerMap.get(o.customerExternalId);
        if (!customerId) continue;
        orderExternalIds.push(o.externalId);
        orderValues.push(
          Prisma.sql`(
            ${randomUUID()}, ${o.externalId}, ${customerId}, ${o.orderedAt}::timestamptz,
            ${o.status}::"OrderStatus", ${o.grossRevenueMicros}::int8, ${o.discountMicros}::int8,
            ${o.shippingChargedMicros}::int8, ${o.taxMicros}::int8, ${o.refundedMicros}::int8,
            ${o.revenueMicros}::int8, ${o.currency}, ${o.cogsMicros}::int8, ${o.isEstimatedCogs}::boolean,
            ${o.shippingCostMicros}::int8, ${o.paymentFeeMicros}::int8, ${o.grossProfitMicros}::int8,
            ${o.isNewCustomer}::boolean, ${o.utmSource ?? null}, ${o.utmCampaign ?? null}
          )`,
        );
      }

      if (orderValues.length === 0) continue;

      await this.prisma.$executeRaw`
        INSERT INTO "orders" (
          "id", "externalId", "customerId", "orderedAt",
          "status", "grossRevenueMicros", "discountMicros",
          "shippingChargedMicros", "taxMicros", "refundedMicros",
          "revenueMicros", "currency", "cogsMicros", "isEstimatedCogs",
          "shippingCostMicros", "paymentFeeMicros", "grossProfitMicros",
          "isNewCustomer", "utmSource", "utmCampaign"
        )
        VALUES ${Prisma.join(orderValues)}
        ON CONFLICT ("externalId")
        DO UPDATE SET
          "orderedAt" = EXCLUDED."orderedAt",
          "status" = EXCLUDED."status",
          "grossRevenueMicros" = EXCLUDED."grossRevenueMicros",
          "discountMicros" = EXCLUDED."discountMicros",
          "shippingChargedMicros" = EXCLUDED."shippingChargedMicros",
          "taxMicros" = EXCLUDED."taxMicros",
          "refundedMicros" = EXCLUDED."refundedMicros",
          "revenueMicros" = EXCLUDED."revenueMicros",
          "currency" = EXCLUDED."currency",
          "cogsMicros" = EXCLUDED."cogsMicros",
          "isEstimatedCogs" = EXCLUDED."isEstimatedCogs",
          "shippingCostMicros" = EXCLUDED."shippingCostMicros",
          "paymentFeeMicros" = EXCLUDED."paymentFeeMicros",
          "grossProfitMicros" = EXCLUDED."grossProfitMicros",
          "isNewCustomer" = EXCLUDED."isNewCustomer",
          "utmSource" = EXCLUDED."utmSource",
          "utmCampaign" = EXCLUDED."utmCampaign"
      `;
      ordersUpserted += orderValues.length;

      const savedOrders = await this.prisma.order.findMany({
        where: { externalId: { in: orderExternalIds } },
        select: { id: true, externalId: true },
      });
      const orderIdMap = new Map(savedOrders.map((o) => [o.externalId, o.id]));
      const savedOrderIds = savedOrders.map((o) => o.id);

      const tpValues: Prisma.Sql[] = [];
      const orderItemValues: Prisma.Sql[] = [];
      for (const o of batch) {
        const orderId = orderIdMap.get(o.externalId);
        if (!orderId) continue;
        for (const tp of o.touchpoints) {
          const campaignId = tp.campaignExternalId
            ? (campaignMap.get(tp.campaignExternalId) ?? null)
            : null;
          const adId = tp.adExternalId ? (adMap.get(tp.adExternalId) ?? null) : null;
          tpValues.push(
            Prisma.sql`(
              ${randomUUID()}, ${orderId}, ${tp.channel},
              ${tp.platform ?? null}::"Platform", ${campaignId}, ${adId},
              ${tp.touchType}::"TouchType", ${tp.touchedAt}::timestamptz, ${tp.position}::int4
            )`,
          );
        }
        for (const li of o.items) {
          orderItemValues.push(
            Prisma.sql`(
              ${randomUUID()}, ${orderId}, ${productIdMap.get(li.sku) ?? null},
              ${li.sku}, ${li.name}, ${li.quantity}::int4,
              ${li.unitPriceMicros}::int8, ${li.unitCogsMicros}::int8,
              ${li.discountMicros}::int8, ${li.lineNetMicros}::int8, ${li.lineCogsMicros}::int8
            )`,
          );
        }
      }

      await this.prisma.$transaction(async (tx) => {
        if (savedOrderIds.length > 0) {
          await tx.touchPoint.deleteMany({
            where: { orderId: { in: savedOrderIds } },
          });
          await tx.orderItem.deleteMany({
            where: { orderId: { in: savedOrderIds } },
          });
        }
        if (tpValues.length > 0) {
          await tx.$executeRaw`
            INSERT INTO "touchpoints" (
              "id", "orderId", "channel", "platform", "campaignId", "adId",
              "touchType", "touchedAt", "position"
            )
            VALUES ${Prisma.join(tpValues)}
          `;
        }
        if (orderItemValues.length > 0) {
          await tx.$executeRaw`
            INSERT INTO "order_items" (
              "id", "orderId", "productId", "sku", "name",
              "quantity", "unitPriceMicros", "unitCogsMicros",
              "discountMicros", "lineNetMicros", "lineCogsMicros"
            )
            VALUES ${Prisma.join(orderItemValues)}
          `;
        }
      });
      touchpointsUpserted += tpValues.length;
    }

    let annotationsInserted = 0;
    for (const ann of annotations) {
      const dt = new Date(`${ann.date}T00:00:00.000Z`);
      const existing = await this.prisma.annotation.findFirst({
        where: { date: dt, text: ann.text },
      });
      if (!existing) {
        await this.prisma.annotation.create({
          data: {
            date: dt,
            text: ann.text,
            platform: ann.platform ?? null,
          },
        });
        annotationsInserted += 1;
      }
    }

    return {
      customers: customers.length,
      orders: ordersUpserted,
      touchpoints: touchpointsUpserted,
      annotations: annotationsInserted,
    };
  }
}
