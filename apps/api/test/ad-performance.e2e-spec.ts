import {
  AdPerformanceResponseSchema,
  CampaignsAnalyticsResponseSchema,
  TimeseriesResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Ad and ad group performance API', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const connectionIds: string[] = [];
  const prefix = randomUUID();
  const auth = 'Bearer ad-performance-test-token';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'ad-performance-test-token';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) await prisma.connection.deleteMany({ where: { id: { in: connectionIds } } });
    await app?.close();
  });

  it.each(['GOOGLE', 'META'] as const)(
    'returns scoped %s performance, preserves zero, and distinguishes absent metrics',
    async (platform) => {
      const connection = await prisma.connection.create({
        data: { platform, label: prefix, mode: 'DEMO' },
      });
      connectionIds.push(connection.id);
      const account = await prisma.adAccount.create({
        data: {
          platform,
          connectionId: connection.id,
          name: 'Test advertiser',
          externalId: prefix,
          currency: 'USD',
          timezone: 'Asia/Dhaka',
        },
      });
      const campaign = await prisma.campaign.create({
        data: { platform, accountId: account.id, name: 'Campaign', externalId: 'cmp' },
      });
      const group = await prisma.adGroup.create({
        data: { platform, campaignId: campaign.id, name: 'Main group', externalId: 'main' },
      });
      const sibling = await prisma.adGroup.create({
        data: { platform, campaignId: campaign.id, name: 'Sibling group', externalId: 'sibling' },
      });
      const [mainAd, emptyAd, otherAd] = await Promise.all([
        prisma.ad.create({
          data: { platform, adGroupId: group.id, name: 'Main ad', externalId: 'main' },
        }),
        prisma.ad.create({
          data: { platform, adGroupId: group.id, name: 'No metrics', externalId: 'empty' },
        }),
        prisma.ad.create({
          data: { platform, adGroupId: sibling.id, name: 'Other ad', externalId: 'other' },
        }),
      ]);
      const common = {
        platform,
        accountId: account.id,
        campaignId: campaign.id,
        currency: 'USD',
      };
      const day = new Date('2026-11-02T00:00:00.000Z');
      await prisma.metricDaily.createMany({
        data: [
          {
            ...common,
            entityType: 'CAMPAIGN',
            entityId: campaign.id,
            date: day,
            costMicros: 99_000_000n,
          },
          {
            ...common,
            entityType: 'AD_GROUP',
            entityId: sibling.id,
            date: day,
            costMicros: 89_000_000n,
          },
          {
            ...common,
            entityType: 'AD_GROUP',
            entityId: group.id,
            date: day,
            costMicros: 10_000_000n,
          },
          { ...common, entityType: 'AD', entityId: otherAd.id, date: day, costMicros: 89_000_000n },
          {
            ...common,
            entityType: 'AD',
            entityId: mainAd.id,
            date: day,
            costMicros: 10_000_000n,
            impressions: 100,
            clicks: 4,
          },
          {
            ...common,
            entityType: 'AD',
            entityId: mainAd.id,
            date: new Date('2026-10-31T00:00:00.000Z'),
            costMicros: 0n,
          },
        ],
      });
      const server = request(app.getHttpServer());
      const range = 'from=2026-11-01&to=2026-11-02';
      const scoped = await server
        .get(`/api/v1/analytics/timeseries?${range}&adGroupId=${group.id}&entityType=AD`)
        .set('Authorization', auth)
        .expect(200);
      const scopedSeries = TimeseriesResponseSchema.parse(scoped.body);
      expect(scopedSeries.series.map((point) => point.costMicros)).toEqual(['10000000']);
      expect(scopedSeries.previousSeries.map((point) => point.costMicros)).toEqual(['0']);

      const defaultGroupTrend = await server
        .get(`/api/v1/analytics/timeseries?${range}&adGroupId=${group.id}`)
        .set('Authorization', auth)
        .expect(200);
      expect(TimeseriesResponseSchema.parse(defaultGroupTrend.body).series[0]?.costMicros).toBe(
        '10000000',
      );

      const groupRes = await server
        .get(`/api/v1/analytics/entities/AD_GROUP/${group.id}?${range}`)
        .set('Authorization', auth)
        .expect(200);
      const groupPerformance = AdPerformanceResponseSchema.parse(groupRes.body);
      expect(groupPerformance.entity).toMatchObject({
        platform,
        id: group.id,
        accountId: account.id,
        adGroup: null,
      });
      expect(groupPerformance.totals?.costMicros).toBe('10000000');

      const adRes = await server
        .get(`/api/v1/analytics/entities/AD/${mainAd.id}?${range}`)
        .set('Authorization', auth)
        .expect(200);
      const adPerformance = AdPerformanceResponseSchema.parse(adRes.body);
      expect(adPerformance.entity.adGroup).toEqual({ id: group.id, name: group.name });
      expect(adPerformance.totals).toMatchObject({
        costMicros: '10000000',
        clicks: 4,
        ctr: 0.04,
        cpaMicros: null,
      });
      expect(adPerformance.series.map((point) => point.date)).toEqual(['2026-11-02']);
      expect(adPerformance.previousTotals?.costMicros).toBe('0');

      const emptyRes = await server
        .get(`/api/v1/analytics/entities/AD/${emptyAd.id}?${range}`)
        .set('Authorization', auth)
        .expect(200);
      expect(AdPerformanceResponseSchema.parse(emptyRes.body).totals).toBeNull();

      const groupAds = await server
        .get(`/api/v1/analytics/campaigns?${range}&level=ad&adGroupId=${group.id}&sort=cpaMicros`)
        .set('Authorization', auth)
        .expect(200);
      expect(CampaignsAnalyticsResponseSchema.parse(groupAds.body).data).toMatchObject([
        { id: mainAd.id, hasMetrics: true, metrics: { cpaMicros: null } },
        { id: emptyAd.id, hasMetrics: false },
      ]);

      await server
        .get(`/api/v1/analytics/entities/AD/${otherAd.id}?${range}&adGroupId=${group.id}`)
        .set('Authorization', auth)
        .expect(404);
    },
  );
});
