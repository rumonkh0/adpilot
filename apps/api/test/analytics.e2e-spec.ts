import {
  AlertsResponseSchema,
  AnnotationItemSchema,
  AnnotationsResponseSchema,
  ApiErrorResponseSchema,
  AttributionResponseSchema,
  AuctionInsightsResponseSchema,
  AuditLogResponseSchema,
  BreakdownResponseSchema,
  BudgetForecastResponseSchema,
  BudgetPlanItemSchema,
  BudgetSimulatorResponseSchema,
  BudgetsListResponseSchema,
  CampaignsAnalyticsResponseSchema,
  CohortLtvResponseSchema,
  CreativeFatigueResponseSchema,
  CreativesAnalyticsResponseSchema,
  CrossChannelResponseSchema,
  OverviewResponseSchema,
  ProductsProfitabilityResponseSchema,
  QualityScoreResponseSchema,
  SearchTermsResponseSchema,
  TimeseriesResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { PLANTED_STORIES } from '../src/adapters/mock/generator/planted-stories';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Analytics, Alerts & Annotations API (e2e + planted stories)', () => {
  jest.setTimeout(60_000);

  let app: INestApplication;
  let prisma: PrismaService;

  const authHeader = 'Bearer test-analytics-token';
  const from = '2026-10-31';
  const to = '2026-11-29';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-analytics-token';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const syncService = app.get(SyncService);

    const { googleConnection, metaConnection } = await syncService.ensureDemoEnvironment();
    await prisma.syncRun.updateMany({
      where: {
        connectionId: { in: [googleConnection.id, metaConnection.id] },
        status: 'RUNNING',
      },
      data: { status: 'FAILED', error: 'Cleaned up before analytics e2e' },
    });

    // Sync 60 days (so both current 30d and previous 30d comparison periods exist)
    await syncService.runSync({
      connectionId: googleConnection.id,
      from: '2026-10-01',
      to: '2026-11-29',
    });
    await syncService.runSync({
      connectionId: metaConnection.id,
      from: '2026-10-01',
      to: '2026-11-29',
    });
    await syncService.syncDemoBusinessData();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /analytics/overview returns contract-compliant KPIs with string money and platform breakdown', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/analytics/overview?from=${from}&to=${to}&compareTo=previous`)
      .set('Authorization', authHeader)
      .expect(200);

    const parsed = OverviewResponseSchema.parse(res.body);
    expect(typeof parsed.totals.costMicros).toBe('string');
    expect(typeof parsed.totals.conversionValueMicros).toBe('string');
    expect(BigInt(parsed.totals.costMicros)).toBeGreaterThan(0n);
    expect(parsed.byPlatform).toHaveLength(2);
    expect(parsed.compareTo).toBeDefined();
    expect(parsed.deltaPct).toBeDefined();
    expect(parsed.sparklines.costMicros.length).toBe(30);
    expect(parsed.topCampaigns.length).toBeGreaterThan(0);
    expect(BigInt(parsed.totals.cpmMicros)).toBeGreaterThan(0n);
    expect(parsed.byPlatform[0]?.cpmMicros).toBeDefined();
    expect(parsed.unitEconomics.validOrders).toBeGreaterThan(100);
    expect(parsed.unitEconomics.cancelledOrders).toBeGreaterThan(0);
    expect(parsed.unitEconomics.refundedOrders).toBeGreaterThan(0);
    expect(BigInt(parsed.unitEconomics.aovMicros)).toBeGreaterThan(0n);
    expect(BigInt(parsed.unitEconomics.grossProfitMicros)).toBeGreaterThan(0n);
    expect(parsed.unitEconomics.poas).toBeGreaterThan(0);
  });

  it('GET /analytics/timeseries returns daily series, previousSeries, and annotations', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/analytics/timeseries?from=${from}&to=${to}&compareTo=previous`)
      .set('Authorization', authHeader)
      .expect(200);

    const parsed = TimeseriesResponseSchema.parse(res.body);
    expect(parsed.series).toHaveLength(30);
    expect(parsed.previousSeries).toHaveLength(30);
    expect(parsed.annotations.length).toBeGreaterThanOrEqual(1);
  });

  it('Planted Story #2: GET /analytics/campaigns surfaces budget-limited "Brand - Search" + supports multi-level drill-down', async () => {
    const cmpRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=GOOGLE&level=campaign`)
      .set('Authorization', authHeader)
      .expect(200);

    const cmpParsed = CampaignsAnalyticsResponseSchema.parse(cmpRes.body);
    expect(cmpParsed.data).toHaveLength(8);

    const brandSearch = cmpParsed.data.find(
      (c) => c.name === PLANTED_STORIES.BUDGET_LIMITED_CAMPAIGN_NAME,
    );
    expect(brandSearch).toBeDefined();
    expect(brandSearch?.metrics.lostIsBudget).toBeGreaterThan(0.28);
    expect(brandSearch?.metrics.roas).toBeGreaterThan(4.5);

    // Drill down to ad_group, ad, and keyword levels
    const adGroupRes = await request(app.getHttpServer())
      .get(
        `/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=GOOGLE&level=ad_group&parentId=${brandSearch?.id}`,
      )
      .set('Authorization', authHeader)
      .expect(200);
    const agParsed = CampaignsAnalyticsResponseSchema.parse(adGroupRes.body);
    expect(agParsed.data.length).toBeGreaterThanOrEqual(2);

    const kwRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=GOOGLE&level=keyword`)
      .set('Authorization', authHeader)
      .expect(200);
    const kwParsed = CampaignsAnalyticsResponseSchema.parse(kwRes.body);
    expect(kwParsed.data.length).toBeGreaterThan(0);

    // Keyword level on META -> 422 NOT_SUPPORTED
    const metaKwErr = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=META&level=keyword`)
      .set('Authorization', authHeader)
      .expect(422);
    expect(ApiErrorResponseSchema.parse(metaKwErr.body).code).toBe('NOT_SUPPORTED');
  });

  it('GET /analytics/breakdown returns dimensional breakdowns including hour_x_day heatmap', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/analytics/breakdown?from=${from}&to=${to}&platform=GOOGLE&type=hour_x_day&metric=conversions`)
      .set('Authorization', authHeader)
      .expect(200);

    const parsed = BreakdownResponseSchema.parse(res.body);
    expect(parsed.type).toBe('hour_x_day');
    expect(parsed.rows.length).toBeGreaterThan(20);
    expect(parsed.rows[0]?.value).toMatch(/^(mon|tue|wed|thu|fri|sat|sun)\|\d{2}$/);
  });

  it('Planted Story #3: GET /analytics/search-terms detects wasted terms & rejects META with 422', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/analytics/search-terms?from=${from}&to=${to}&wasteOnly=true`)
      .set('Authorization', authHeader)
      .expect(200);

    const parsed = SearchTermsResponseSchema.parse(res.body);
    expect(parsed.data.length).toBeGreaterThanOrEqual(25);
    expect(BigInt(parsed.summary.wastedCostMicros)).toBeGreaterThan(500_000_000n);
    expect(parsed.data[0]?.isWaste).toBe(true);
    expect(parsed.data[0]?.suggestedNegative).not.toBeNull();
    expect(parsed.currency).toBe('USD');
    expect(BigInt(parsed.data[0]!.cpmMicros)).toBeGreaterThan(0n);
    expect(BigInt(parsed.data[0]!.cpcMicros)).toBeGreaterThan(0n);

    const metaRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/search-terms?from=${from}&to=${to}&platform=META`)
      .set('Authorization', authHeader)
      .expect(422);
    expect(ApiErrorResponseSchema.parse(metaRes.body).code).toBe('NOT_SUPPORTED');
  });

  it('GET /analytics/quality-score and /auction-insights return Google reports and reject META', async () => {
    const qsRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/quality-score?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);
    const qsParsed = QualityScoreResponseSchema.parse(qsRes.body);
    expect(qsParsed.spendWeightedQualityScore).toBeGreaterThan(0);
    expect(qsParsed.distribution.length).toBeGreaterThan(0);

    const aiRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/auction-insights?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);
    const aiParsed = AuctionInsightsResponseSchema.parse(aiRes.body);
    expect(aiParsed.data.length).toBeGreaterThanOrEqual(3);

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/quality-score?platform=META`)
      .set('Authorization', authHeader)
      .expect(422);

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/auction-insights?platform=META`)
      .set('Authorization', authHeader)
      .expect(422);
  });

  it('Planted Story #1: GET /analytics/creatives and /creative-fatigue detect "Reel - Summer Hook v2"', async () => {
    const crRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/creatives?from=${from}&to=${to}&platform=META`)
      .set('Authorization', authHeader)
      .expect(200);
    const crParsed = CreativesAnalyticsResponseSchema.parse(crRes.body);
    expect(crParsed.data.length).toBeGreaterThanOrEqual(10);
    expect(crParsed.data.some((c) => c.videoFunnel !== null)).toBe(true);

    const fatRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/creative-fatigue?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);
    const fatParsed = CreativeFatigueResponseSchema.parse(fatRes.body);

    const fatiguedReel = fatParsed.data.find(
      (f) => f.name === PLANTED_STORIES.FATIGUED_CREATIVE_NAME,
    );
    expect(fatiguedReel).toBeDefined();
    expect(fatiguedReel?.frequency.end).toBeGreaterThan(4.2);
    expect(fatiguedReel?.ctr.end).toBeLessThan(fatiguedReel!.ctr.start * 0.6);
  });

  it('Planted Stories #4 & #5: GET /analytics/cross-channel detects tracking outage, double-claim spike, MER, nCAC, and Marginal ROAS', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/analytics/cross-channel?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);

    const parsed = CrossChannelResponseSchema.parse(res.body);
    expect(BigInt(parsed.blended.revenueMicros)).toBeGreaterThan(0n);
    expect(BigInt(parsed.blended.spendMicros)).toBeGreaterThan(0n);
    expect(parsed.blended.mer).toBeGreaterThan(1.0);
    expect(parsed.blended.newCustomers).toBeGreaterThan(100);
    expect(parsed.unitEconomics.validOrders).toBeGreaterThan(100);
    expect(parsed.unitEconomics.cancelledOrders).toBeGreaterThan(0);
    expect(BigInt(parsed.unitEconomics.aovMicros)).toBeGreaterThan(0n);
    expect(parsed.unitEconomics.poas).toBeGreaterThan(0);
    expect(parsed.marginal.length).toBeGreaterThanOrEqual(10);

    const trackingBroken = parsed.discrepancies.find(
      (d) => d.type === 'TRACKING_BROKEN' && d.date === PLANTED_STORIES.TRACKING_BROKEN_DATE,
    );
    expect(trackingBroken).toBeDefined();
    expect(trackingBroken?.orders).toBeGreaterThanOrEqual(40);

    const doubleClaim = parsed.discrepancies.find(
      (d) => d.type === 'DOUBLE_CLAIM' && d.date === PLANTED_STORIES.DOUBLE_CLAIM_SPIKE_DATE,
    );
    expect(doubleClaim).toBeDefined();
    expect(doubleClaim?.orders).toBeGreaterThanOrEqual(40);
  });

  it('POST /analytics/budget-simulator and GET /analytics/attribution return valid projections & multi-touch journeys', async () => {
    const simRes = await request(app.getHttpServer())
      .post('/api/v1/analytics/budget-simulator')
      .set('Authorization', authHeader)
      .send({
        period: { from, to },
        shifts: [{ from: { platform: 'META' }, to: { platform: 'GOOGLE' }, percent: 20 }],
      })
      .expect(200);

    const simParsed = BudgetSimulatorResponseSchema.parse(simRes.body);
    expect(BigInt(simParsed.baseline.spendMicros)).toBeGreaterThan(0n);
    expect(simParsed.scenario.spendMicros).toBe(simParsed.baseline.spendMicros);
    expect(BigInt(simParsed.scenario.revenueMicros)).toBeGreaterThan(0n);

    const attrRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/attribution?from=${from}&to=${to}&model=LINEAR`)
      .set('Authorization', authHeader)
      .expect(200);
    const attrParsed = AttributionResponseSchema.parse(attrRes.body);
    expect(attrParsed.channels.length).toBeGreaterThanOrEqual(3);
    expect(attrParsed.topPaths.length).toBeGreaterThan(0);
    expect(attrParsed.channels[0]?.grossProfitMicros).toBeDefined();
    const googleCh = attrParsed.channels.find((c) => c.platform === 'GOOGLE');
    expect(googleCh?.poas).not.toBeNull();
  });

  it('Alerts detection & deduplication + Annotations CRUD work end to end', async () => {
    // Detect alerts twice -> dedupeKey prevents duplicate rows
    await request(app.getHttpServer())
      .post(`/api/v1/alerts/detect?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/alerts/detect?from=${from}&to=${to}`)
      .set('Authorization', authHeader)
      .expect(200);

    const alertsRes = await request(app.getHttpServer())
      .get('/api/v1/alerts')
      .set('Authorization', authHeader)
      .expect(200);
    const alertsParsed = AlertsResponseSchema.parse(alertsRes.body);

    const types = new Set(alertsParsed.data.map((a) => a.type));
    expect(types.has('CREATIVE_FATIGUE')).toBe(true);
    expect(types.has('BUDGET_LIMITED')).toBe(true);
    expect(types.has('TRACKING_BROKEN')).toBe(true);

    const firstAlertId = alertsParsed.data[0]!.id;
    await request(app.getHttpServer())
      .patch(`/api/v1/alerts/${firstAlertId}`)
      .set('Authorization', authHeader)
      .send({ status: 'ACKNOWLEDGED' })
      .expect(200);

    // Annotations CRUD
    const createdAnn = await request(app.getHttpServer())
      .post('/api/v1/annotations')
      .set('Authorization', authHeader)
      .send({ date: '2026-11-15', text: 'New winter creative launched', platform: 'META' })
      .expect(201);
    const annItem = AnnotationItemSchema.parse(createdAnn.body);

    const listAnn = await request(app.getHttpServer())
      .get('/api/v1/annotations?from=2026-11-01&to=2026-11-29')
      .set('Authorization', authHeader)
      .expect(200);
    const listParsed = AnnotationsResponseSchema.parse(listAnn.body);
    expect(listParsed.data.some((a) => a.id === annItem.id)).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/annotations/${annItem.id}`)
      .set('Authorization', authHeader)
      .expect(200);
  });

  it('buckets orders by account timezone (Asia/Dhaka) across UTC midnight boundaries', async () => {
    // 2026-11-28T20:30:00.000Z === 2026-11-29 02:30:00 Asia/Dhaka (+06:00)
    const beforeNov28 = OverviewResponseSchema.parse(
      (
        await request(app.getHttpServer())
          .get('/api/v1/analytics/overview?from=2026-11-28&to=2026-11-28&compareTo=none')
          .set('Authorization', authHeader)
          .expect(200)
      ).body,
    );
    const beforeNov29 = OverviewResponseSchema.parse(
      (
        await request(app.getHttpServer())
          .get('/api/v1/analytics/overview?from=2026-11-29&to=2026-11-29&compareTo=none')
          .set('Authorization', authHeader)
          .expect(200)
      ).body,
    );

    const customer = await prisma.customer.create({
      data: { externalId: 'cust-tz-dhaka-test' },
    });
    try {
      await prisma.order.create({
        data: {
          externalId: 'ord-tz-dhaka-test',
          customerId: customer.id,
          orderedAt: new Date('2026-11-28T20:30:00.000Z'),
          status: 'COMPLETED',
          grossRevenueMicros: 50_000_000n,
          revenueMicros: 50_000_000n,
          currency: 'USD',
          cogsMicros: 25_000_000n,
          grossProfitMicros: 25_000_000n,
        },
      });

      const afterNov28 = OverviewResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .get('/api/v1/analytics/overview?from=2026-11-28&to=2026-11-28&compareTo=none')
            .set('Authorization', authHeader)
            .expect(200)
        ).body,
      );
      const afterNov29 = OverviewResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .get('/api/v1/analytics/overview?from=2026-11-29&to=2026-11-29&compareTo=none')
            .set('Authorization', authHeader)
            .expect(200)
        ).body,
      );

      expect(afterNov28.unitEconomics.validOrders).toBe(beforeNov28.unitEconomics.validOrders);
      expect(afterNov29.unitEconomics.validOrders).toBe(beforeNov29.unitEconomics.validOrders + 1);
      expect(BigInt(afterNov29.unitEconomics.netRevenueMicros)).toBe(
        BigInt(beforeNov29.unitEconomics.netRevenueMicros) + 50_000_000n,
      );
    } finally {
      await prisma.customer.delete({ where: { id: customer.id } });
    }
  });

  it('Planted Story #6 (M4-3): Meta "False Winner" has platform roas > 3.5 while trueMetrics.trueRoas < trueMetrics.breakEvenRoas, and ad-level trueMetrics are populated', async () => {
    const cmpRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=META&level=campaign&sort=trueRoas&order=asc`)
      .set('Authorization', authHeader)
      .expect(200);
    const cmpParsed = CampaignsAnalyticsResponseSchema.parse(cmpRes.body);
    expect(cmpParsed.data).toHaveLength(10);

    const falseWinner = cmpParsed.data.find(
      (c) => c.externalId === PLANTED_STORIES.FALSE_WINNER_CAMPAIGN_EXTERNAL_ID,
    );
    expect(falseWinner).toBeDefined();
    expect(falseWinner!.metrics.roas).toBeGreaterThan(3.5);
    expect(falseWinner!.trueMetrics).toBeDefined();
    expect(falseWinner!.trueMetrics!.validOrders).toBeGreaterThanOrEqual(50);
    expect(falseWinner!.trueMetrics!.breakEvenRoas).not.toBeNull();
    expect(falseWinner!.trueMetrics!.trueRoas).toBeLessThan(
      falseWinner!.trueMetrics!.breakEvenRoas!,
    );
    expect(falseWinner!.trueMetrics!.trueRoas).toBeLessThan(2.5);
    expect(falseWinner!.trueMetrics!.sampleConfidence).toBe('HIGH');

    // Ad-level trueMetrics populated from TouchPoint.adId
    const adRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${from}&to=${to}&platform=META&level=ad&campaignId=${falseWinner!.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    const adParsed = CampaignsAnalyticsResponseSchema.parse(adRes.body);
    const adWithOrders = adParsed.data.find(
      (a) => a.externalId.startsWith('meta-ad-05-') && (a.trueMetrics?.validOrders ?? 0) > 10,
    );
    expect(adWithOrders).toBeDefined();
    expect(BigInt(adWithOrders!.trueMetrics!.trueRevenueMicros)).toBeGreaterThan(0n);

    // Attribution breakEvenRoas populated
    const attrRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/attribution?from=${from}&to=${to}&model=LAST_TOUCH`)
      .set('Authorization', authHeader)
      .expect(200);
    const attrParsed = AttributionResponseSchema.parse(attrRes.body);
    const metaCh = attrParsed.channels.find((c) => c.platform === 'META');
    expect(metaCh?.breakEvenRoas).not.toBeNull();
  });

  it('M4-3 SKU Ad Profitability, Budget Plans + VAT + Forecast (audited), and Customer Cohort LTV work end to end', async () => {
    // 1. SKU-level Ad Profitability
    const skuRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/products-profitability?from=${from}&to=${to}&limit=30`)
      .set('Authorization', authHeader)
      .expect(200);
    const skuParsed = ProductsProfitabilityResponseSchema.parse(skuRes.body);
    expect(skuParsed.data.length).toBeGreaterThanOrEqual(10);
    const ssdSku = skuParsed.data.find((s) => s.sku === 'GB-SSD-001');
    expect(ssdSku).toBeDefined();
    expect(ssdSku!.unitsSold).toBeGreaterThan(20);
    expect(BigInt(ssdSku!.netRevenueMicros)).toBeGreaterThan(0n);
    expect(BigInt(ssdSku!.directAdSpendMicros)).toBeGreaterThan(0n);
    expect(ssdSku!.activeAdsCount).toBeGreaterThanOrEqual(1);

    // 2. Budget Plan upsert (@Roles('ADMIN'), audited) + Budget Forecast with VAT & 3/7/14 MA
    const putBudgetRes = await request(app.getHttpServer())
      .put('/api/v1/settings/budgets')
      .set('Authorization', authHeader)
      .send({
        yearMonth: '2026-11',
        currency: 'USD',
        monthlyBudgetMicros: '40000000000',
        targetMarginPct: 30,
        vatTaxPct: 15,
        defaultShippingCostMicros: '4500000',
        paymentGatewayFeePct: 2.2,
      })
      .expect(200);
    const savedBudget = BudgetPlanItemSchema.parse(putBudgetRes.body);
    expect(savedBudget.vatTaxPct).toBe(15);

    try {
      const listBudgetsRes = await request(app.getHttpServer())
        .get('/api/v1/settings/budgets?yearMonth=2026-11')
        .set('Authorization', authHeader)
        .expect(200);
      const listBudgetsParsed = BudgetsListResponseSchema.parse(listBudgetsRes.body);
      expect(listBudgetsParsed.data.some((b) => b.id === savedBudget.id)).toBe(true);

      const auditRes = await request(app.getHttpServer())
        .get('/api/v1/audit-log?action=budget_plan.upsert')
        .set('Authorization', authHeader)
        .expect(200);
      const auditParsed = AuditLogResponseSchema.parse(auditRes.body);
      expect(auditParsed.data.some((a) => a.entityId === savedBudget.id)).toBe(true);

      const forecastRes = await request(app.getHttpServer())
        .get('/api/v1/analytics/budget-forecast?yearMonth=2026-11')
        .set('Authorization', authHeader)
        .expect(200);
      const forecastParsed = BudgetForecastResponseSchema.parse(forecastRes.body);
      expect(forecastParsed.yearMonth).toBe('2026-11');
      expect(forecastParsed.daysInMonth).toBe(30);
      expect(forecastParsed.elapsedDays).toBeGreaterThanOrEqual(29);
      expect(forecastParsed.elapsedDays).toBeLessThanOrEqual(30);
      expect(forecastParsed.remainingDays).toBe(30 - forecastParsed.elapsedDays);
      expect(forecastParsed.vatTaxPct).toBe(15);
      expect(BigInt(forecastParsed.spentToDateMicros)).toBeGreaterThan(0n);
      expect(BigInt(forecastParsed.spentWithVatToDateMicros)).toBeGreaterThan(
        BigInt(forecastParsed.spentToDateMicros),
      );
      expect(forecastParsed.movingAverages.map((m) => m.windowDays)).toEqual([3, 7, 14]);
      expect(BigInt(forecastParsed.projectedMonthEndSpendWithVatMicros)).toBeGreaterThanOrEqual(
        BigInt(forecastParsed.spentWithVatToDateMicros),
      );
      expect(BigInt(forecastParsed.projectedMonthEndRevenueMicros)).toBeGreaterThan(0n);
    } finally {
      await prisma.budgetPlan.delete({ where: { id: savedBudget.id } });
    }

    // Fallback when no BudgetPlan exists for month -> uses active campaign daily budgets * daysInMonth
    const fallbackRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/budget-forecast?yearMonth=2026-10')
      .set('Authorization', authHeader)
      .expect(200);
    const fallbackParsed = BudgetForecastResponseSchema.parse(fallbackRes.body);
    expect(fallbackParsed.vatTaxPct).toBe(0);
    expect(BigInt(fallbackParsed.monthlyBudgetMicros)).toBeGreaterThan(0n);
    expect(fallbackParsed.daysInMonth).toBe(31);

    // 3. Customer Cohort LTV & Retention
    const cohortRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/cohorts?months=12')
      .set('Authorization', authHeader)
      .expect(200);
    const cohortParsed = CohortLtvResponseSchema.parse(cohortRes.body);
    expect(cohortParsed.cohorts.length).toBeGreaterThanOrEqual(6);
    expect(cohortParsed.summary.totalCustomers).toBeGreaterThan(1000);
    expect(cohortParsed.summary.newCustomerOrderSharePct).toBeGreaterThan(0);
    expect(cohortParsed.summary.repeatCustomerRatePct).toBeGreaterThan(0);
    expect(BigInt(cohortParsed.summary.averageLtvGrossProfitMicros)).toBeGreaterThan(0n);
    expect(BigInt(cohortParsed.summary.blendedNcacMicros)).toBeGreaterThan(0n);
    expect(cohortParsed.summary.ltvToCacRatio).toBeGreaterThan(0);
    expect(cohortParsed.summary.estimatedPaybackDays).toBeGreaterThan(0);
    const oldestCohort = cohortParsed.cohorts[0]!;
    expect(oldestCohort.revenueByMonthOffset['+0m']).toBeDefined();
    expect(oldestCohort.revenueByMonthOffset['+1m']).toBeDefined();
    expect(oldestCohort.revenueByMonthOffset['+3m']).toBeDefined();
    expect(oldestCohort.revenueByMonthOffset['+6m']).toBeDefined();
  });
});
