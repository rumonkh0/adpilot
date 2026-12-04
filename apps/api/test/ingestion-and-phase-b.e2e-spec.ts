import { createHmac } from 'crypto';
import {
  ApiErrorResponseSchema,
  AttributionResponseSchema,
  AuditLogResponseSchema,
  CampaignsAnalyticsResponseSchema,
  CreativesAnalyticsResponseSchema,
  CrossChannelResponseSchema,
  DraftValidateResponseSchema,
  IngestOrdersResponseSchema,
  IngestWebsiteLeadsResponseSchema,
  ProductsListResponseSchema,
  PublishDraftResponseSchema,
  UpdateOrderStatusResponseSchema,
  UpsertProductsCogsResponseSchema,
  WebsiteLeadsListResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Webhook Ingestion & Phase B (YouTube Metrics, Display Banners & Live Bidding) (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleAccountId: string;
  let metaAccountId: string;
  let googleCampaignId: string;
  let googleAdGroupId: string;
  let googleTrackerId: string;
  let metaTrackerId: string;
  let dateFrom: string;
  let dateTo: string;

  const authHeader = 'Bearer test-ingestion-token';
  const webhookSecret = 'globalbrand-test-webhook-secret-2026';

  function signBody(payload: unknown): string {
    const raw = Buffer.from(JSON.stringify(payload), 'utf8');
    return `sha256=${createHmac('sha256', webhookSecret).update(raw).digest('hex')}`;
  }

  async function cleanupTestRecords() {
    await prisma.websiteLead.deleteMany({
      where: { externalId: { startsWith: 'gb-lead-' } },
    });
    await prisma.order.deleteMany({
      where: { externalId: { startsWith: 'gb-ord-' } },
    });
    await prisma.product.deleteMany({
      where: { sku: { startsWith: 'GB-TEST-' } },
    });
    await prisma.customer.deleteMany({
      where: { externalId: { startsWith: 'cust_sha256_' } },
    });
    await prisma.campaign.deleteMany({
      where: { externalId: { startsWith: 'google-mock-' } },
    });
    await prisma.creative.deleteMany({
      where: { externalId: { startsWith: 'google-mock-' } },
    });
    if (googleTrackerId || metaTrackerId) {
      const trackerIds = [googleTrackerId, metaTrackerId].filter(Boolean);
      await prisma.conversionEventLog.deleteMany({
        where: { trackerId: { in: trackerIds } },
      });
      await prisma.conversionTracker.deleteMany({
        where: { id: { in: trackerIds } },
      });
    }
    if (googleAccountId) {
      await prisma.draft.deleteMany({ where: { accountId: googleAccountId } });
    }
  }

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-ingestion-token';
    process.env['WEBHOOK_SECRET'] = webhookSecret;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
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
      data: { status: 'FAILED', error: 'Cleaned up before ingestion e2e' },
    });

    const metricCount = await prisma.metricDaily.count();
    if (metricCount === 0) {
      await syncService.seedFullDemoData();
    }

    const accounts = await prisma.adAccount.findMany({
      where: { connectionId: { in: [googleConnection.id, metaConnection.id] } },
    });
    googleAccountId = accounts.find((a) => a.platform === 'GOOGLE')!.id;
    metaAccountId = accounts.find((a) => a.platform === 'META')!.id;

    const gCmp = await prisma.campaign.findFirst({
      where: { accountId: googleAccountId, channelType: 'SEARCH' },
      include: { adGroups: true },
    });
    googleCampaignId = gCmp!.id;
    googleAdGroupId = gCmp!.adGroups[0]!.id;

    const latest = await prisma.metricDaily.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    dateTo = latest!.date.toISOString().slice(0, 10);
    const d = new Date(`${dateTo}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    dateFrom = d.toISOString().slice(0, 10);

    await cleanupTestRecords();

    const gTrackerRes = await request(app.getHttpServer())
      .post('/api/v1/conversions/trackers')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        name: 'GlobalBrand Google Purchase',
        kind: 'GOOGLE_CONVERSION_ACTION',
        category: 'PURCHASE',
      })
      .expect(201);
    googleTrackerId = gTrackerRes.body.id as string;

    const mTrackerRes = await request(app.getHttpServer())
      .post('/api/v1/conversions/trackers')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        name: 'GlobalBrand Meta Pixel',
        kind: 'PIXEL',
        category: 'PURCHASE',
      })
      .expect(201);
    metaTrackerId = mTrackerRes.body.id as string;
  });

  afterAll(async () => {
    await cleanupTestRecords();
    await app.close();
  });

  it('1. Rejects unsigned/invalid webhook requests and ingests orders idempotently via HMAC with CAPI forwarding & zero raw PII', async () => {
    const rawEmail = 'vip.shopper@globalbrand.com.bd';
    const rawPhone = '+880-1711-223344';

    const orderPayload = {
      orders: [
        {
          externalId: 'gb-ord-1001',
          orderedAt: `${dateTo}T10:15:00.000Z`,
          revenueMicros: '125000000',
          currency: 'USD',
          email: rawEmail,
          phone: rawPhone,
          country: 'BD',
          utmSource: 'google_ads',
          utmCampaign: 'Brand - Search',
          utmContent: 'google-ad-01-1-1',
          gclid: 'gclid_gb_1001',
          landingPage: 'https://www.globalbrand.com.bd/laptops',
        },
        {
          externalId: 'gb-ord-1002',
          orderedAt: `${dateTo}T11:30:00.000Z`,
          revenueMicros: '75000000',
          currency: 'USD',
          email: rawEmail,
          fbclid: 'fbclid_gb_1002',
          utmSource: 'meta_ads',
        },
      ],
      forwardConversions: {
        enabled: true,
        googleTrackerId,
        metaTrackerId,
        consent: { adUserData: 'GRANTED', adPersonalization: 'GRANTED' },
      },
    };

    // Missing auth -> 401
    await request(app.getHttpServer()).post('/api/v1/webhooks/orders').send(orderPayload).expect(401);

    // Invalid HMAC -> 401
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/orders')
      .set('X-Webhook-Signature', `sha256=${'0'.repeat(64)}`)
      .send(orderPayload)
      .expect(401);

    // Valid HMAC -> upserts orders, synthesizes touchpoints, forwards CAPI & Enhanced Conversions
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/webhooks/orders')
      .set('X-Webhook-Signature', signBody(orderPayload))
      .send(orderPayload)
      .expect(200);
    const parsed1 = IngestOrdersResponseSchema.parse(res1.body);
    expect(parsed1.ordersUpserted).toBe(2);
    expect(parsed1.touchpointsCreated).toBe(2);
    expect(parsed1.conversionsForwarded.googleSent).toBe(2);
    expect(parsed1.conversionsForwarded.metaSent).toBe(2);

    // Repeat identical webhook -> idempotent orders & 100% deduplicated conversion events
    const res2 = await request(app.getHttpServer())
      .post('/api/v1/webhooks/orders')
      .set('X-Webhook-Signature', signBody(orderPayload))
      .send(orderPayload)
      .expect(200);
    const parsed2 = IngestOrdersResponseSchema.parse(res2.body);
    expect(parsed2.ordersUpserted).toBe(2);
    expect(parsed2.conversionsForwarded.googleSent).toBe(0);
    expect(parsed2.conversionsForwarded.metaSent).toBe(0);
    expect(parsed2.conversionsForwarded.deduplicatedSkipped).toBe(4);

    // Verify TouchPoint.adId resolution via utmContent ('google-ad-01-1-1')
    const savedOrder = await prisma.order.findUnique({
      where: { externalId: 'gb-ord-1001' },
      include: { touchpoints: true },
    });
    const expectedAd = await prisma.ad.findFirst({
      where: { externalId: 'google-ad-01-1-1' },
      select: { id: true },
    });
    expect(expectedAd).not.toBeNull();
    expect(savedOrder?.touchpoints[0]?.adId).toBe(expectedAd!.id);

    // Verify audit_log NEVER contains raw PII
    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-log?action=webhook.orders_ingest')
      .set('Authorization', authHeader)
      .expect(200);
    const auditText = JSON.stringify(AuditLogResponseSchema.parse(auditRes.body));
    expect(auditText).not.toContain(rawEmail);
    expect(auditText).not.toContain('223344');

    // Verify ingested orders reflect in cross-channel & attribution analytics
    const crossRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/cross-channel?from=${dateFrom}&to=${dateTo}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(CrossChannelResponseSchema.parse(crossRes.body).blended.mer).toBeGreaterThan(0);

    const attrRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/attribution?from=${dateFrom}&to=${dateTo}&model=LINEAR`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(AttributionResponseSchema.parse(attrRes.body).channels.length).toBeGreaterThan(0);
  });

  it('1b. Resolves SKU COGS, updates order lifecycle to CANCELLED/REFUNDED, and excludes cancelled orders from recognized unit economics & CAPI', async () => {
    const cogsRes = await request(app.getHttpServer())
      .put('/api/v1/products/cogs')
      .set('Authorization', authHeader)
      .send({
        products: [
          {
            sku: 'GB-TEST-001',
            name: 'Test Wireless Router',
            currency: 'USD',
            priceMicros: '100000000',
            unitCogsMicros: '45000000',
            isActive: true,
          },
        ],
      })
      .expect(200);
    expect(UpsertProductsCogsResponseSchema.parse(cogsRes.body).upserted).toBe(1);

    const listProdRes = await request(app.getHttpServer())
      .get('/api/v1/products')
      .set('Authorization', authHeader)
      .expect(200);
    expect(ProductsListResponseSchema.parse(listProdRes.body).data.some((p) => p.sku === 'GB-TEST-001')).toBe(true);

    // Ingest 1 COMPLETED order with SKU + 1 pre-CANCELLED order (CANCELLED must NOT forward to CAPI)
    const skuOrderPayload = {
      orders: [
        {
          externalId: 'gb-ord-cogs-1',
          orderedAt: `${dateTo}T08:00:00.000Z`,
          status: 'COMPLETED',
          revenueMicros: '100000000',
          grossRevenueMicros: '100000000',
          shippingCostMicros: '5000000',
          paymentFeeMicros: '2000000',
          currency: 'USD',
          email: 'cogs.buyer@globalbrand.com.bd',
          gclid: 'gclid_cogs_1',
          items: [
            {
              sku: 'GB-TEST-001',
              name: 'Test Wireless Router',
              quantity: 1,
              unitPriceMicros: '100000000',
            },
          ],
        },
        {
          externalId: 'gb-ord-cancelled-1',
          orderedAt: `${dateTo}T09:00:00.000Z`,
          status: 'CANCELLED',
          revenueMicros: '0',
          grossRevenueMicros: '90000000',
          currency: 'USD',
          email: 'cancelled.buyer@globalbrand.com.bd',
          gclid: 'gclid_cancelled_1',
        },
      ],
      forwardConversions: {
        enabled: true,
        googleTrackerId,
        consent: { adUserData: 'GRANTED', adPersonalization: 'GRANTED' },
      },
    };

    const ingRes = await request(app.getHttpServer())
      .post('/api/v1/webhooks/orders')
      .set('X-Webhook-Signature', signBody(skuOrderPayload))
      .send(skuOrderPayload)
      .expect(200);
    const parsedIng = IngestOrdersResponseSchema.parse(ingRes.body);
    expect(parsedIng.ordersUpserted).toBe(2);
    // Only the COMPLETED order forwarded; pre-CANCELLED order skipped CAPI
    expect(parsedIng.conversionsForwarded.googleSent).toBe(1);

    const savedOrder = await prisma.order.findUnique({ where: { externalId: 'gb-ord-cogs-1' } });
    expect(savedOrder?.cogsMicros).toBe(45_000_000n);
    expect(savedOrder?.isEstimatedCogs).toBe(false);
    // 100M - 45M COGS - 5M shipping - 2M fee = 48M gross profit
    expect(savedOrder?.grossProfitMicros).toBe(48_000_000n);

    // Transition COMPLETED order to CANCELLED -> recognized revenue & grossProfit zero out
    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/webhooks/orders/gb-ord-cogs-1')
      .set('X-Webhook-Signature', signBody({ status: 'CANCELLED', reason: 'Customer cancelled before dispatch' }))
      .send({ status: 'CANCELLED', reason: 'Customer cancelled before dispatch' })
      .expect(200);
    const parsedPatch = UpdateOrderStatusResponseSchema.parse(patchRes.body);
    expect(parsedPatch.status).toBe('CANCELLED');
    expect(parsedPatch.revenueMicros).toBe('0');
    expect(parsedPatch.grossProfitMicros).toBe('0');
  });

  it('2. Ingests first-party website leads idempotently via HMAC and lists them without raw PII', async () => {
    const rawLeadEmail = 'corp.buyer@globalbrand.com.bd';
    const leadPayload = {
      leads: [
        {
          externalId: 'gb-lead-501',
          submittedAt: `${dateTo}T12:00:00.000Z`,
          formName: 'corporate-bulk-quote',
          estimatedValueMicros: '250000000',
          currency: 'USD',
          email: rawLeadEmail,
          gclid: 'gclid_lead_501',
          utmSource: 'google_ads',
          utmCampaign: 'Brand - Search',
          landingPage: 'https://www.globalbrand.com.bd/corporate',
          attributes: { category: 'Laptops', qty: 15 },
        },
      ],
      forwardConversions: {
        enabled: true,
        googleTrackerId,
      },
    };

    const res = await request(app.getHttpServer())
      .post('/api/v1/webhooks/leads')
      .set('X-Webhook-Signature', signBody(leadPayload))
      .send(leadPayload)
      .expect(200);
    const parsed = IngestWebsiteLeadsResponseSchema.parse(res.body);
    expect(parsed.leadsUpserted).toBe(1);
    expect(parsed.conversionsForwarded.googleSent).toBe(1);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/webhooks/leads?formName=corporate-bulk-quote')
      .set('Authorization', authHeader)
      .expect(200);
    const list = WebsiteLeadsListResponseSchema.parse(listRes.body);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]?.hasHashedEmail).toBe(true);
    expect(list.data[0]?.platform).toBe('GOOGLE');
    expect(JSON.stringify(list)).not.toContain(rawLeadEmail);
  });

  it('3. Exposes Google YouTube VIDEO retention metrics & publishes standalone Google DISPLAY banner drafts PAUSED', async () => {
    // Re-sync demo metrics so updated YOUTUBE_VIDEO creative type + Google video metrics populate DB
    const syncSvc = app.get(SyncService);
    await syncSvc.seedFullDemoData();

    const ytCreativesRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/creatives?from=${dateFrom}&to=${dateTo}&platform=GOOGLE&type=YOUTUBE_VIDEO`)
      .set('Authorization', authHeader)
      .expect(200);
    const ytCreatives = CreativesAnalyticsResponseSchema.parse(ytCreativesRes.body);
    expect(ytCreatives.data.length).toBeGreaterThan(0);
    expect(ytCreatives.data[0]?.videoFunnel).not.toBeNull();
    expect(ytCreatives.data[0]?.videoFunnel?.thruPlays).toBeGreaterThan(0);

    const gCmpsRes = await request(app.getHttpServer())
      .get(`/api/v1/analytics/campaigns?from=${dateFrom}&to=${dateTo}&platform=GOOGLE&level=campaign`)
      .set('Authorization', authHeader)
      .expect(200);
    const gCmps = CampaignsAnalyticsResponseSchema.parse(gCmpsRes.body);
    const ytCmp = gCmps.data.find((c) => c.channelType === 'VIDEO');
    expect(ytCmp?.metrics.thruPlays).toBeGreaterThan(0);

    // Google DISPLAY banner draft: invalid missing images -> 422; valid -> validate -> approve -> publish PAUSED
    const badDisplayDraft = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: {
          platform: 'GOOGLE',
          name: 'Invalid Display Banner',
          channelType: 'DISPLAY',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          adGroups: [{ name: 'Group 1', ads: [{ headlines: ['Only Headline'] }] }],
        },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/drafts/${badDisplayDraft.body.id}/validate`)
      .set('Authorization', authHeader)
      .expect(422);

    const displayDraft = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: {
          platform: 'GOOGLE',
          name: 'GlobalBrand Display Banners',
          channelType: 'DISPLAY',
          dailyBudgetMicros: '30000000',
          currency: 'USD',
          adGroups: [
            {
              name: 'Homepage Retargeting',
              bidAmountMicros: '400000',
              ads: [
                {
                  name: 'Laptop Promo RDA',
                  type: 'RESPONSIVE_DISPLAY',
                  headlines: ['Shop Global Brand', 'Official Store BD'],
                  longHeadline: 'Explore Official Laptops & Tech at Global Brand',
                  descriptions: ['Nationwide delivery.', 'Official warranty included.'],
                  businessName: 'Global Brand',
                  marketingImageAssetIds: ['1111'],
                  squareMarketingImageAssetIds: ['2222'],
                  finalUrl: 'https://www.globalbrand.com.bd/',
                },
              ],
            },
          ],
        },
      })
      .expect(201);

    const valRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${displayDraft.body.id}/validate`)
      .set('Authorization', authHeader)
      .expect(200);
    const val = DraftValidateResponseSchema.parse(valRes.body);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${displayDraft.body.id}/approve`)
      .set('Authorization', authHeader)
      .send({ version: val.version, note: 'Display banner approved' })
      .expect(200);

    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${displayDraft.body.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: appRes.body.version })
      .expect(200);
    const pub = PublishDraftResponseSchema.parse(pubRes.body);
    expect(pub.platformStatus).toBe('PAUSED');
    expect(pub.createdChildren?.ads).toBe(1);
  });

  it('4. Executes guarded campaign bidding & ad group CPC bid updates and blocks oversized bid jumps in audit_log', async () => {
    const okBid = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/bidding`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'perf-lead')
      .send({
        strategy: 'TARGET_CPA',
        targetCpaMicros: '10000000',
        currency: 'USD',
        reason: 'Tune CPA target',
      })
      .expect(200);
    expect(okBid.body.biddingStrategy).toBe('TARGET_CPA');

    // +50% CPA jump exceeds default ±20% guardrail -> 422 GUARDRAIL_BLOCKED + audit_log BLOCKED
    const blockedBid = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/bidding`)
      .set('Authorization', authHeader)
      .send({
        strategy: 'TARGET_CPA',
        targetCpaMicros: '15000000',
        currency: 'USD',
      })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedBid.body).code).toBe('GUARDRAIL_BLOCKED');

    const auditBlocked = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?action=bidding.update&outcome=BLOCKED&entityId=${googleCampaignId}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(AuditLogResponseSchema.parse(auditBlocked.body).data.length).toBeGreaterThanOrEqual(1);

    // Valid AdGroup CPC bid update (within ±20% or initial)
    const agDetail = await request(app.getHttpServer())
      .get(`/api/v1/ad-groups/${googleAdGroupId}`)
      .set('Authorization', authHeader)
      .expect(200);
    const currentBid = BigInt(agDetail.body.bidAmountMicros ?? '500000');
    const nextBid = ((currentBid * 110n) / 100n).toString();

    const okAgBid = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${googleAdGroupId}/budget`)
      .set('Authorization', authHeader)
      .send({
        bidAmountMicros: nextBid,
        currency: 'USD',
        reason: 'Adjust CPC +10%',
      })
      .expect(200);
    expect(okAgBid.body.bidAmountMicros).toBe(nextBid);
  });
});
