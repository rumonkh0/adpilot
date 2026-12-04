import {
  ApiErrorResponseSchema,
  RunSyncResponseSchema,
  SyncCursorsResponseSchema,
  SyncRunsResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Sync Engine & Raw SQL Bulk Upsert (e2e + integration)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let syncService: SyncService;
  let googleConnectionId: string;
  let metaConnectionId: string;

  const authHeader = 'Bearer test-sync-token';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-sync-token';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    syncService = app.get(SyncService);

    const env = await syncService.ensureDemoEnvironment();
    googleConnectionId = env.googleConnection.id;
    metaConnectionId = env.metaConnection.id;

    // Clean up any leftover RUNNING rows from interrupted prior runs
    await prisma.syncRun.updateMany({
      where: {
        connectionId: { in: [googleConnectionId, metaConnectionId] },
        status: 'RUNNING',
      },
      data: { status: 'FAILED', error: 'Cleaned up prior interrupted test run' },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function countTables(): Promise<{
    accounts: number;
    campaigns: number;
    adGroups: number;
    creatives: number;
    ads: number;
    keywords: number;
    metricsDaily: number;
    metricsBreakdown: number;
    searchTerms: number;
    auctionInsights: number;
  }> {
    const [
      accounts,
      campaigns,
      adGroups,
      creatives,
      ads,
      keywords,
      metricsDaily,
      metricsBreakdown,
      searchTerms,
      auctionInsights,
    ] = await Promise.all([
      prisma.adAccount.count({
        where: { connectionId: { in: [googleConnectionId, metaConnectionId] } },
      }),
      prisma.campaign.count({
        where: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
      }),
      prisma.adGroup.count({
        where: {
          campaign: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
        },
      }),
      prisma.creative.count({
        where: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
      }),
      prisma.ad.count({
        where: {
          adGroup: {
            campaign: {
              account: { connectionId: { in: [googleConnectionId, metaConnectionId] } },
            },
          },
        },
      }),
      prisma.keyword.count({
        where: {
          adGroup: {
            campaign: {
              account: { connectionId: { in: [googleConnectionId, metaConnectionId] } },
            },
          },
        },
      }),
      prisma.metricDaily.count({
        where: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
      }),
      prisma.metricBreakdown.count({
        where: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
      }),
      prisma.searchTerm.count({
        where: {
          campaign: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
        },
      }),
      prisma.auctionInsight.count({
        where: {
          campaign: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
        },
      }),
    ]);

    return {
      accounts,
      campaigns,
      adGroups,
      creatives,
      ads,
      keywords,
      metricsDaily,
      metricsBreakdown,
      searchTerms,
      auctionInsights,
    };
  }

  it('I1 & I5: runs full Google + Meta sync twice with zero duplicates and valid polymorphic entityIds', async () => {
    // Sync a 16-day window (exercises 14-day backfill chunking + raw SQL bulk upsert)
    const from = '2026-11-14';
    const to = '2026-11-29';

    const g1 = await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: googleConnectionId, from, to })
      .expect(202);
    const g1Body = RunSyncResponseSchema.parse(g1.body);
    expect(g1Body.runIds).toHaveLength(6);

    const m1 = await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: metaConnectionId, from, to })
      .expect(202);
    const m1Body = RunSyncResponseSchema.parse(m1.body);
    expect(m1Body.runIds).toHaveLength(5);

    const countsAfterFirst = await countTables();
    expect(countsAfterFirst.accounts).toBe(2);
    expect(countsAfterFirst.campaigns).toBe(18);
    expect(countsAfterFirst.metricsDaily).toBeGreaterThan(1000);
    expect(countsAfterFirst.metricsBreakdown).toBeGreaterThan(2000);
    expect(countsAfterFirst.searchTerms).toBeGreaterThan(500);
    expect(countsAfterFirst.auctionInsights).toBeGreaterThan(100);

    // Run exact same sync a second time -> counts must be 100% identical (I1)
    await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: googleConnectionId, from, to })
      .expect(202);

    await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: metaConnectionId, from, to })
      .expect(202);

    const countsAfterSecond = await countTables();
    expect(countsAfterSecond).toEqual(countsAfterFirst);

    // Verify Invariant I5: every synced metrics_daily.entityId resolves to a real structure row
    const [campaigns, adGroups, ads, keywords, campaignMetrics, adMetrics] = await Promise.all([
      prisma.campaign.findMany({ select: { id: true } }),
      prisma.adGroup.findMany({ select: { id: true } }),
      prisma.ad.findMany({ select: { id: true } }),
      prisma.keyword.findMany({ select: { id: true } }),
      prisma.metricDaily.findMany({
        where: { entityType: 'CAMPAIGN' },
        select: { entityId: true },
        distinct: ['entityId'],
      }),
      prisma.metricDaily.findMany({
        where: { entityType: 'AD' },
        select: { entityId: true },
        distinct: ['entityId'],
      }),
    ]);

    const campaignSet = new Set(campaigns.map((c) => c.id));
    const adGroupSet = new Set(adGroups.map((g) => g.id));
    const adSet = new Set(ads.map((a) => a.id));
    const keywordSet = new Set(keywords.map((k) => k.id));

    expect(adGroupSet.size).toBeGreaterThan(0);
    expect(keywordSet.size).toBeGreaterThan(0);

    for (const row of campaignMetrics) {
      expect(campaignSet.has(row.entityId)).toBe(true);
    }
    for (const row of adMetrics) {
      expect(adSet.has(row.entityId)).toBe(true);
    }

    // Verify multi-level metrics & platform-specific breakdown types all landed
    const breakdownDistinct = await prisma.metricBreakdown.findMany({
      where: { account: { connectionId: { in: [googleConnectionId, metaConnectionId] } } },
      select: { platform: true, breakdownType: true },
      distinct: ['platform', 'breakdownType'],
    });
    const googleBdTypes = new Set(
      breakdownDistinct.filter((b) => b.platform === 'GOOGLE').map((b) => b.breakdownType),
    );
    const metaBdTypes = new Set(
      breakdownDistinct.filter((b) => b.platform === 'META').map((b) => b.breakdownType),
    );
    expect(googleBdTypes.has('DEVICE')).toBe(true);
    expect(googleBdTypes.has('COUNTRY')).toBe(true);
    expect(googleBdTypes.has('NETWORK')).toBe(true);
    expect(metaBdTypes.has('PLACEMENT')).toBe(true);
    expect(metaBdTypes.has('AGE_GENDER')).toBe(true);
  });

  it('advances SyncCursor and re-pulls last 7 days on incremental sync', async () => {
    const cursorsRes = await request(app.getHttpServer())
      .get(`/api/v1/sync/cursors?connectionId=${googleConnectionId}`)
      .set('Authorization', authHeader)
      .expect(200);

    const cursors = SyncCursorsResponseSchema.parse(cursorsRes.body);
    const dailyCursor = cursors.data.find((c) => c.job === 'METRICS_DAILY');
    expect(dailyCursor?.lastSuccessfulDate).toBe('2026-11-29');

    // Incremental run without from/to should start at 2026-11-29 - 7 days = 2026-11-22
    const incRes = await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: googleConnectionId, jobs: ['METRICS_DAILY'] })
      .expect(202);
    const { runIds } = RunSyncResponseSchema.parse(incRes.body);

    const runsRes = await request(app.getHttpServer())
      .get(`/api/v1/sync/runs?connectionId=${googleConnectionId}&job=METRICS_DAILY&limit=5`)
      .set('Authorization', authHeader)
      .expect(200);
    const runs = SyncRunsResponseSchema.parse(runsRes.body);
    const latestRun = runs.data.find((r) => r.id === runIds[0]);

    expect(latestRun).toBeDefined();
    expect(latestRun?.status).toBe('SUCCESS');
    expect(latestRun?.dateFrom).toBe('2026-11-22');
    expect(latestRun?.dateTo).toBe('2026-11-29');
    expect(latestRun?.rowsUpserted).toBeGreaterThan(0);
  });

  it('rejects explicit SEARCH_TERMS sync on META with 422 NOT_SUPPORTED', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/sync/run')
      .set('Authorization', authHeader)
      .send({ connectionId: metaConnectionId, jobs: ['SEARCH_TERMS'] })
      .expect(422);

    const err = ApiErrorResponseSchema.parse(res.body);
    expect(err.code).toBe('NOT_SUPPORTED');
  });

  it('rejects concurrent duplicate run with 409 INVALID_STATE when a job is already RUNNING', async () => {
    const fakeActiveRun = await prisma.syncRun.create({
      data: {
        connectionId: metaConnectionId,
        platform: 'META',
        job: 'QUALITY',
        status: 'RUNNING',
      },
    });

    try {
      const res = await request(app.getHttpServer())
        .post('/api/v1/sync/run')
        .set('Authorization', authHeader)
        .send({ connectionId: metaConnectionId, jobs: ['QUALITY'] })
        .expect(409);

      const err = ApiErrorResponseSchema.parse(res.body);
      expect(err.code).toBe('INVALID_STATE');
    } finally {
      await prisma.syncRun.delete({ where: { id: fakeActiveRun.id } });
    }
  });
});
