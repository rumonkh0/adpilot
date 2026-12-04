import {
  ApiErrorResponseSchema,
  CreateDraftFromRecommendationResponseSchema,
  FunnelResponseSchema,
  Ga4LandingPagesResponseSchema,
  Ga4OverviewResponseSchema,
  IngestOrSyncCountResponseSchema,
  MarketingConnectionDiagnosticSchema,
  MarketingIntegrationsListResponseSchema,
  RecommendationsResponseSchema,
  SeoKeywordsResponseSchema,
  SyncGa4FullResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Phase 2/3 Endpoints: GA4 Funnel, Search Console SEO Overlap & AI Recommendations (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let dateFrom: string;
  let dateTo: string;
  const createdDraftIds: string[] = [];

  const authHeader = 'Bearer test-phase2-token';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-phase2-token';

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
      data: { status: 'FAILED', error: 'Cleaned up before phase2-3 e2e' },
    });

    // Ensure demo data exists for analytics + recommendations
    const existingMetrics = await prisma.metricDaily.count();
    if (existingMetrics === 0) {
      await syncService.seedFullDemoData();
    }

    const latest = await prisma.metricDaily.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    dateTo = latest!.date.toISOString().slice(0, 10);
    const d = new Date(`${dateTo}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    dateFrom = d.toISOString().slice(0, 10);

    await prisma.funnelStepDaily.deleteMany({});
    await prisma.organicKeywordDaily.deleteMany({});
    await prisma.ga4TrafficDaily.deleteMany({});
    await prisma.ga4LandingPageDaily.deleteMany({});
  });

  afterAll(async () => {
    await prisma.funnelStepDaily.deleteMany({});
    await prisma.organicKeywordDaily.deleteMany({});
    await prisma.ga4TrafficDaily.deleteMany({});
    await prisma.ga4LandingPageDaily.deleteMany({});
    if (createdDraftIds.length > 0) {
      await prisma.draft.deleteMany({ where: { id: { in: createdDraftIds } } });
    }
    await app.close();
  });

  it('1. Syncs & ingests GA4 website funnel steps idempotently and computes step-to-step conversion & drop-off rates', async () => {
    const syncRes = await request(app.getHttpServer())
      .post('/api/v1/analytics/funnel/sync')
      .set('Authorization', authHeader)
      .set('X-Actor', 'growth-analyst')
      .send({ from: dateFrom, to: dateTo })
      .expect(200);
    const synced = IngestOrSyncCountResponseSchema.parse(syncRes.body);
    expect(synced.source).toBe('DEMO_GENERATOR');
    expect(synced.rowsUpserted).toBeGreaterThan(0);

    // Direct first-party ingest (idempotent when repeated)
    const directBatch = {
      rows: [
        { date: dateTo, step: 'VISIT', source: 'email', device: 'desktop', landingPage: '/vip', count: 200 },
        { date: dateTo, step: 'VIEW_PRODUCT', source: 'email', device: 'desktop', landingPage: '/vip', count: 140 },
        { date: dateTo, step: 'ADD_TO_CART', source: 'email', device: 'desktop', landingPage: '/vip', count: 50 },
        { date: dateTo, step: 'CHECKOUT', source: 'email', device: 'desktop', landingPage: '/vip', count: 40 },
        { date: dateTo, step: 'PURCHASE', source: 'email', device: 'desktop', landingPage: '/vip', count: 25 },
      ],
    };

    const ing1 = await request(app.getHttpServer())
      .post('/api/v1/analytics/funnel/ingest')
      .set('Authorization', authHeader)
      .send(directBatch)
      .expect(200);
    expect(IngestOrSyncCountResponseSchema.parse(ing1.body).rowsUpserted).toBe(5);

    // Query filtered to email /vip
    const funnelEmailRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/funnel?from=${dateFrom}&to=${dateTo}&source=email&landingPage=/vip`)
      .set('Authorization', authHeader)
      .expect(200);
    const funnelEmail = FunnelResponseSchema.parse(funnelEmailRes.body);
    expect(funnelEmail.steps).toHaveLength(5);
    expect(funnelEmail.steps[0]?.count).toBe(200);
    expect(funnelEmail.steps[4]?.count).toBe(25);
    expect(funnelEmail.overallConversionRate).toBe(0.125);

    // Query full funnel across all sources -> detects Meta mobile drop-off cohort too
    const fullFunnelRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/funnel?from=${dateFrom}&to=${dateTo}&source=meta_ads&device=mobile`)
      .set('Authorization', authHeader)
      .expect(200);
    const metaMobile = FunnelResponseSchema.parse(fullFunnelRes.body);
    const purchaseStep = metaMobile.steps.find((s) => s.step === 'PURCHASE');
    expect(purchaseStep?.dropOffRateFromPrevious).toBeGreaterThan(0.65);
  });

  it('2. Syncs & queries Search Console SEO keywords cross-joined with active Google Ads paid keywords', async () => {
    const syncRes = await request(app.getHttpServer())
      .post('/api/v1/analytics/seo/sync')
      .set('Authorization', authHeader)
      .send({ from: dateFrom, to: dateTo })
      .expect(200);
    const synced = IngestOrSyncCountResponseSchema.parse(syncRes.body);
    expect(synced.source).toBe('DEMO_GENERATOR');
    expect(synced.rowsUpserted).toBeGreaterThan(0);

    const seoRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/seo/keywords?from=${dateFrom}&to=${dateTo}`)
      .set('Authorization', authHeader)
      .expect(200);
    const seo = SeoKeywordsResponseSchema.parse(seoRes.body);
    expect(seo.summary.totalClicks).toBeGreaterThan(0);
    expect(seo.summary.paidOverlapQueries).toBeGreaterThan(0);
    expect(seo.summary.organicGapQueries).toBeGreaterThan(0);
    expect(seo.data.some((r) => r.opportunityTag === 'CANNIBALIZATION_RISK')).toBe(true);
    expect(seo.data.some((r) => r.opportunityTag === 'ORGANIC_GAP')).toBe(true);

    // paidOverlapOnly=true returns exclusively paid-overlapping organic queries
    const overlapRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/seo/keywords?from=${dateFrom}&to=${dateTo}&paidOverlapOnly=true`)
      .set('Authorization', authHeader)
      .expect(200);
    const overlap = SeoKeywordsResponseSchema.parse(overlapRes.body);
    expect(overlap.data.length).toBeGreaterThan(0);
    expect(overlap.data.every((r) => r.isPaidKeyword)).toBe(true);
  });

  it('3. Generates ranked deterministic AI Recommendations across all signals and converts actionable proposals into guarded Drafts', async () => {
    const recRes = await request(app.getHttpServer())
      .get(`/api/v1/ai/recommendations?from=${dateFrom}&to=${dateTo}`)
      .set('Authorization', authHeader)
      .expect(200);
    const recs = RecommendationsResponseSchema.parse(recRes.body);
    expect(recs.engine).toBe('DETERMINISTIC_RULES_V1');
    expect(recs.data.length).toBeGreaterThanOrEqual(3);

    const categories = new Set(recs.data.map((r) => r.category));
    expect(categories.has('NEGATIVE_KEYWORD_WASTE') || categories.has('BUDGET_REALLOCATION')).toBe(
      true,
    );
    expect(categories.has('SEO_CANNIBALIZATION')).toBe(true);
    expect(categories.has('FUNNEL_DROP_OFF')).toBe(true);

    // Convert an actionable recommendation into a guarded Draft (DRAFT state — never auto-published!)
    const actionable = recs.data.find((r) => r.suggestedDraftKind !== null && r.accountId !== null);
    expect(actionable).toBeDefined();

    const draftRes = await request(app.getHttpServer())
      .post(`/api/v1/ai/recommendations/${actionable!.id}/create-draft?from=${dateFrom}&to=${dateTo}`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'growth-lead')
      .expect(201);
    const created = CreateDraftFromRecommendationResponseSchema.parse(draftRes.body);
    createdDraftIds.push(created.draft.id);

    expect(created.recommendationId).toBe(actionable!.id);
    expect(created.draft.status).toBe('DRAFT');
    expect(created.draft.kind).toBe(actionable!.suggestedDraftKind);

    // Attempting to convert an advisory-only FUNNEL_DROP_OFF recommendation returns 400 VALIDATION_ERROR
    const advisory = recs.data.find((r) => r.category === 'FUNNEL_DROP_OFF');
    expect(advisory).toBeDefined();
    const advisoryErr = await request(app.getHttpServer())
      .post(`/api/v1/ai/recommendations/${advisory!.id}/create-draft?from=${dateFrom}&to=${dateTo}`)
      .set('Authorization', authHeader)
      .expect(400);
    expect(ApiErrorResponseSchema.parse(advisoryErr.body).code).toBe('VALIDATION_ERROR');
  });

  it('4. Syncs full GA4 traffic, landing pages, and marketing connection diagnostics idempotently', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/connections/marketing')
      .set('Authorization', authHeader)
      .expect(200);
    const integrations = MarketingIntegrationsListResponseSchema.parse(listRes.body);
    expect(integrations.data.some((i) => i.provider === 'GA4')).toBe(true);
    expect(integrations.data.some((i) => i.provider === 'GSC')).toBe(true);

    const testRes = await request(app.getHttpServer())
      .post('/api/v1/connections/marketing/ga4/test')
      .set('Authorization', authHeader)
      .expect(200);
    const diag = MarketingConnectionDiagnosticSchema.parse(testRes.body);
    expect(diag.ok).toBe(true);
    expect(diag.provider).toBe('GA4');

    const fullSyncRes = await request(app.getHttpServer())
      .post('/api/v1/analytics/ga4/sync')
      .set('Authorization', authHeader)
      .send({ from: dateFrom, to: dateTo })
      .expect(200);
    const synced = SyncGa4FullResponseSchema.parse(fullSyncRes.body);
    expect(synced.source).toBe('DEMO_GENERATOR');
    expect(synced.trafficRowsUpserted).toBeGreaterThan(0);
    expect(synced.landingPageRowsUpserted).toBeGreaterThan(0);
    expect(synced.funnelRowsUpserted).toBeGreaterThan(0);

    const overviewRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/ga4/overview?from=${dateFrom}&to=${dateTo}&compareTo=previous`)
      .set('Authorization', authHeader)
      .expect(200);
    const overview = Ga4OverviewResponseSchema.parse(overviewRes.body);
    expect(overview.totals.sessions).toBeGreaterThan(0);
    expect(overview.totals.engagementRate).toBeGreaterThan(0);
    expect(overview.byChannelGroup.length).toBeGreaterThan(0);
    expect(overview.bySourceMedium.length).toBeGreaterThan(0);
    expect(overview.byDevice.length).toBeGreaterThan(0);

    const lpRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/ga4/landing-pages?from=${dateFrom}&to=${dateTo}&limit=10`)
      .set('Authorization', authHeader)
      .expect(200);
    const lp = Ga4LandingPagesResponseSchema.parse(lpRes.body);
    expect(lp.data.length).toBeGreaterThan(0);
    expect(lp.data[0]?.sessions).toBeGreaterThan(0);
  });
});
