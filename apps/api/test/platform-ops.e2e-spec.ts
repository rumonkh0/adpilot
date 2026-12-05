import {
  AudienceItemSchema,
  AudiencesListResponseSchema,
  AuditLogResponseSchema,
  ConversionTrackerItemSchema,
  DraftDetailSchema,
  DraftSummarySchema,
  DraftValidateResponseSchema,
  ExperimentItemSchema,
  ExperimentsListResponseSchema,
  ExtensionItemSchema,
  KeywordIdeasResponseSchema,
  LeadsListResponseSchema,
  MediaAssetItemSchema,
  MediaAssetsListResponseSchema,
  ProductCatalogsListResponseSchema,
  PromotablePagesResponseSchema,
  PublishCreativeResponseSchema,
  PublishDraftResponseSchema,
  SendConversionEventsResponseSchema,
  TargetingSearchResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Advanced Platform Capabilities: Media, Nested Tree Publish, Audiences, CAPI, Discovery, Extensions, Catalogs & Experiments (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleAccountId: string;
  let metaAccountId: string;
  let googleControlCampaignId: string;
  let googleTreatmentCampaignId: string;

  const authHeader = 'Bearer test-ops-token';

  async function cleanupMockEntities() {
    await prisma.campaign.deleteMany({
      where: {
        OR: [
          { externalId: { startsWith: 'google-mock-' } },
          { externalId: { startsWith: 'meta-mock-' } },
        ],
      },
    });
    await prisma.creative.deleteMany({
      where: {
        OR: [
          { externalId: { startsWith: 'google-mock-' } },
          { externalId: { startsWith: 'meta-mock-' } },
          { name: 'Live Published Meta Creative' },
        ],
      },
    });
    if (googleAccountId && metaAccountId) {
      const accIds = [googleAccountId, metaAccountId];
      await prisma.mediaAsset.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.audience.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.conversionTracker.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.adExtension.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.productCatalog.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.experiment.deleteMany({ where: { accountId: { in: accIds } } });
      await prisma.draft.deleteMany({ where: { accountId: { in: accIds } } });
    }
  }

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-ops-token';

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
      data: { status: 'FAILED', error: 'Cleaned up before platform-ops e2e' },
    });

    await syncService.runSync({
      connectionId: googleConnection.id,
      jobs: ['ACCOUNTS', 'STRUCTURE'],
    });
    await syncService.runSync({
      connectionId: metaConnection.id,
      jobs: ['ACCOUNTS', 'STRUCTURE'],
    });

    const accounts = await prisma.adAccount.findMany({
      where: { connectionId: { in: [googleConnection.id, metaConnection.id] } },
    });
    googleAccountId = accounts.find((a) => a.platform === 'GOOGLE')!.id;
    metaAccountId = accounts.find((a) => a.platform === 'META')!.id;

    await cleanupMockEntities();

    const gCampaigns = await prisma.campaign.findMany({
      where: { accountId: googleAccountId },
      take: 2,
    });
    googleControlCampaignId = gCampaigns[0]!.id;
    googleTreatmentCampaignId = gCampaigns[1]!.id;
  });

  afterAll(async () => {
    await cleanupMockEntities();
    await app.close();
  });

  it('1. Single-click nested live publish creates Campaign + AdGroups/AdSets + Creatives + Ads + Keywords + Negatives ALL PAUSED, plus lifetime budgets & dayparting schedules', async () => {
    // Google nested Search tree with adSchedule, RSA, positive keywords, and negative keywords
    const gDraftRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .set('X-Actor', 'growth-ops')
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: {
          platform: 'GOOGLE',
          name: 'Full Nested Search Launch',
          channelType: 'SEARCH',
          lifetimeBudgetMicros: '400000000', // $400 lifetime (within default 30x $50 = $1500 cap)
          currency: 'USD',
          adSchedule: [
            { dayOfWeek: 'MON', startHour: 8, endHour: 20, bidModifier: 1.15 },
            { dayOfWeek: 'TUE', startHour: 8, endHour: 20 },
          ],
          adGroups: [
            {
              name: 'Exact Footwear',
              bidAmountMicros: '450000',
              ads: [
                {
                  name: 'Footwear RSA #1',
                  type: 'RSA',
                  headlines: ['Shop Footwear Online', 'Official Brand Store', 'Fast Next-Day Shipping'],
                  descriptions: ['Explore breathable sneakers.', 'Free exchange within 7 days.'],
                  finalUrl: 'https://example.com/footwear',
                },
              ],
              keywords: [
                { text: 'buy sneakers online', matchType: 'EXACT' },
                { text: 'running shoes bd', matchType: 'PHRASE' },
              ],
              negativeKeywords: [{ text: 'free', matchType: 'BROAD' }],
            },
          ],
        },
      })
      .expect(201);

    const gDraft = DraftSummarySchema.parse(gDraftRes.body);

    const gValRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${gDraft.id}/validate`)
      .set('Authorization', authHeader)
      .expect(200);
    const gValidated = DraftValidateResponseSchema.parse(gValRes.body);
    expect(gValidated.guardrail.passed).toBe(true);
    expect(gValidated.guardrail.checks.some((c) => c.rule === 'maxLifetimeBudget')).toBe(true);

    const gAppRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${gDraft.id}/approve`)
      .set('Authorization', authHeader)
      .send({ version: gValidated.version })
      .expect(200);
    const gApproved = DraftDetailSchema.parse(gAppRes.body);

    const gPubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${gDraft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: gApproved.version })
      .expect(200);
    const gPublished = PublishDraftResponseSchema.parse(gPubRes.body);

    expect(gPublished.platformStatus).toBe('PAUSED');
    expect(gPublished.createdChildren).toEqual({
      adGroups: 1,
      creatives: 1,
      ads: 1,
      keywords: 2,
      negativeKeywords: 1,
    });

    // Verify full persisted tree in DB is PAUSED + schedule & lifetime budget persisted
    const gCampaignRes = await request(app.getHttpServer())
      .get(`/api/v1/campaigns/${gPublished.campaignId}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(gCampaignRes.body.status).toBe('PAUSED');
    expect(gCampaignRes.body.lifetimeBudgetMicros).toBe('400000000');
    expect(gCampaignRes.body.adGroups).toHaveLength(1);
    expect(gCampaignRes.body.adGroups[0].status).toBe('PAUSED');
    expect(gCampaignRes.body.negativeKeywords).toHaveLength(1);

    // Update campaign dayparting schedule via PATCH /campaigns/:id/schedule
    const schedRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${gPublished.campaignId}/schedule`)
      .set('Authorization', authHeader)
      .send({
        schedule: [{ dayOfWeek: 'WED', startHour: 9, endHour: 22 }],
        reason: 'Focus midweek peak hours',
      })
      .expect(200);
    expect(schedRes.body.adSchedule).toHaveLength(1);

    // Update lifetime budget (+10% -> passes maxChangePct)
    const lifePatch = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${gPublished.campaignId}/budget`)
      .set('Authorization', authHeader)
      .send({
        lifetimeBudgetMicros: '440000000',
        currency: 'USD',
        reason: 'Extend promo window',
      })
      .expect(200);
    expect(lifePatch.body.lifetimeBudgetMicros).toBe('440000000');
  });

  it('2. Media file upload (.png/.mp4) & live Creative publishing to Meta', async () => {
    const pngBase64 = Buffer.from('fake-png-binary-payload').toString('base64');

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', authHeader)
      .set('X-Actor', 'creative-strategist')
      .send({
        accountId: metaAccountId,
        kind: 'IMAGE',
        name: 'eid-hero-banner.png',
        mimeType: 'image/png',
        contentBase64: pngBase64,
      })
      .expect(201);
    const uploadedMedia = MediaAssetItemSchema.parse(uploadRes.body);
    expect(uploadedMedia.platform).toBe('META');
    expect(uploadedMedia.sizeBytes).toBeGreaterThan(0);
    expect(uploadedMedia.sha256).toHaveLength(64);

    const listMediaRes = await request(app.getHttpServer())
      .get(`/api/v1/media?accountId=${metaAccountId}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(MediaAssetsListResponseSchema.parse(listMediaRes.body).data.length).toBeGreaterThanOrEqual(1);

    // Register creative metadata, then publish live linking the uploaded mediaAssetId
    const crRes = await request(app.getHttpServer())
      .post('/api/v1/creatives')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        type: 'IMAGE',
        name: 'Live Published Meta Creative',
        headline: 'Eid Mega Drop',
        body: 'Tap to shop limited collection.',
        callToAction: 'SHOP_NOW',
        landingUrl: 'https://example.com/eid',
      })
      .expect(201);

    const pubCrRes = await request(app.getHttpServer())
      .post(`/api/v1/creatives/${crRes.body.id}/publish`)
      .set('Authorization', authHeader)
      .send({
        pageId: '1092837465',
        mediaAssetId: uploadedMedia.id,
      })
      .expect(200);
    const pubCr = PublishCreativeResponseSchema.parse(pubCrRes.body);
    expect(pubCr.platform).toBe('META');
    expect(pubCr.externalId.length).toBeGreaterThan(0);
  });

  it('3. Custom Audiences, SHA-256 PII member upload (zero raw PII in audit_log), and Meta Lookalike Audiences', async () => {
    const createAudRes = await request(app.getHttpServer())
      .post('/api/v1/audiences')
      .set('Authorization', authHeader)
      .set('X-Actor', 'crm-manager')
      .send({
        accountId: metaAccountId,
        name: 'High LTV Repeat Buyers',
        kind: 'CUSTOM_LIST',
        retentionDays: 180,
      })
      .expect(201);
    const customAud = AudienceItemSchema.parse(createAudRes.body);

    const rawSecretEmail = 'vip.customer@secret-domain.example';
    const rawSecretPhone = '+880-1711-998877';

    const membersRes = await request(app.getHttpServer())
      .post(`/api/v1/audiences/${customAud.id}/members`)
      .set('Authorization', authHeader)
      .send({
        emails: [rawSecretEmail, 'second.buyer@secret-domain.example'],
        phones: [rawSecretPhone],
        consent: { adUserData: 'GRANTED', adPersonalization: 'GRANTED' },
      })
      .expect(200);
    expect(membersRes.body.uploaded).toBe(2);
    expect(membersRes.body.memberCount).toBe(2);

    // Verify audit_log NEVER contains raw email or phone
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?entityId=${customAud.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    const rawAuditText = JSON.stringify(AuditLogResponseSchema.parse(auditRes.body));
    expect(rawAuditText).not.toContain(rawSecretEmail);
    expect(rawAuditText).not.toContain('1711');

    // Create Meta Lookalike Audience from customAud
    const lalRes = await request(app.getHttpServer())
      .post('/api/v1/audiences/lookalike')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        sourceAudienceId: customAud.id,
        name: '1% Lookalike BD VIPs',
        country: 'BD',
        ratio: 0.01,
      })
      .expect(201);
    const lal = AudienceItemSchema.parse(lalRes.body);
    expect(lal.kind).toBe('LOOKALIKE');
    expect(lal.sourceAudienceId).toBe(customAud.id);

    // Sync & list audiences
    const listAuds = await request(app.getHttpServer())
      .get(`/api/v1/audiences?accountId=${metaAccountId}&sync=true`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(AudiencesListResponseSchema.parse(listAuds.body).data.length).toBeGreaterThanOrEqual(2);
  });

  it('4. Conversion Trackers (Pixel / Google Conversion Action) & deduplicated Server-Side CAPI events', async () => {
    const trackerRes = await request(app.getHttpServer())
      .post('/api/v1/conversions/trackers')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        name: 'Storefront Main Pixel',
        kind: 'PIXEL',
        category: 'PURCHASE',
      })
      .expect(201);
    const tracker = ConversionTrackerItemSchema.parse(trackerRes.body);

    const eventsBatch = [
      {
        eventId: 'order-evt-9001',
        eventName: 'Purchase',
        eventTime: '2026-11-30T11:00:00.000Z',
        valueMicros: '85500000',
        currency: 'USD',
        orderId: 'ORD-9001',
        email: 'capi.buyer@example.com',
        fbp: 'fb.1.1700000000.999999',
        clientIpAddress: '198.51.100.10',
        clientUserAgent: 'Mozilla/5.0 (AdPilot Test)',
        consent: { adUserData: 'GRANTED', adPersonalization: 'GRANTED' },
      },
      {
        eventId: 'order-evt-9002',
        eventName: 'Purchase',
        eventTime: '2026-11-30T11:05:00.000Z',
        valueMicros: '42000000',
        currency: 'USD',
        orderId: 'ORD-9002',
      },
    ];

    // First send -> both sent
    const send1 = await request(app.getHttpServer())
      .post('/api/v1/conversions/events')
      .set('Authorization', authHeader)
      .send({ trackerId: tracker.id, events: eventsBatch })
      .expect(200);
    expect(SendConversionEventsResponseSchema.parse(send1.body)).toEqual({
      sent: 2,
      deduplicatedSkipped: 0,
    });

    // Duplicate retry of exact same eventIds -> 0 sent, 2 skipped (idempotent!)
    const send2 = await request(app.getHttpServer())
      .post('/api/v1/conversions/events')
      .set('Authorization', authHeader)
      .send({ trackerId: tracker.id, events: eventsBatch })
      .expect(200);
    expect(SendConversionEventsResponseSchema.parse(send2.body)).toEqual({
      sent: 0,
      deduplicatedSkipped: 2,
    });
  });

  it('5. Discovery (Targeting Autocomplete + Google Keyword Planner) & Advanced Formats (Lead Forms, Catalogs, Split-Test Experiments)', async () => {
    // Meta targeting autocomplete
    const targetSearch = await request(app.getHttpServer())
      .get(`/api/v1/discovery/targeting?accountId=${metaAccountId}&q=fitness&type=INTEREST`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(TargetingSearchResponseSchema.parse(targetSearch.body).data.length).toBeGreaterThan(0);

    // Meta promotable Facebook pages discovery (200 on Meta, 422 NOT_SUPPORTED on Google)
    const pagesRes = await request(app.getHttpServer())
      .get(`/api/v1/discovery/pages?accountId=${metaAccountId}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(PromotablePagesResponseSchema.parse(pagesRes.body).data.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .get(`/api/v1/discovery/pages?accountId=${googleAccountId}`)
      .set('Authorization', authHeader)
      .expect(422);

    // Google Keyword Planner ideas (200 on Google, 422 NOT_SUPPORTED on Meta)
    const kwIdeasRes = await request(app.getHttpServer())
      .post('/api/v1/discovery/keyword-ideas')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        seedKeywords: ['running shoes', 'trail sneakers'],
      })
      .expect(200);
    const kwIdeas = KeywordIdeasResponseSchema.parse(kwIdeasRes.body);
    expect(kwIdeas.data.length).toBeGreaterThanOrEqual(2);
    expect(BigInt(kwIdeas.data[0]!.highTopOfPageBidMicros)).toBeGreaterThan(0n);

    await request(app.getHttpServer())
      .post('/api/v1/discovery/keyword-ideas')
      .set('Authorization', authHeader)
      .send({ accountId: metaAccountId, seedKeywords: ['shoes'] })
      .expect(422);

    // Meta Instant Lead Form + Sync Leads
    const extRes = await request(app.getHttpServer())
      .post('/api/v1/extensions')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        kind: 'META_INSTANT_FORM',
        name: 'Wholesale Inquiry Instant Form',
        spec: {
          pageId: '1092837465',
          privacyPolicyUrl: 'https://example.com/privacy',
        },
      })
      .expect(201);
    const ext = ExtensionItemSchema.parse(extRes.body);

    const syncLeadsRes = await request(app.getHttpServer())
      .post(`/api/v1/extensions/${ext.id}/sync-leads`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(syncLeadsRes.body.synced).toBeGreaterThan(0);

    const listLeadsRes = await request(app.getHttpServer())
      .get(`/api/v1/leads?extensionId=${ext.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(LeadsListResponseSchema.parse(listLeadsRes.body).data.length).toBeGreaterThan(0);

    // Product Catalogs sync & list
    const catsRes = await request(app.getHttpServer())
      .get(`/api/v1/catalogs?accountId=${metaAccountId}&sync=true`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(ProductCatalogsListResponseSchema.parse(catsRes.body).data.length).toBeGreaterThan(0);

    // A/B Split-Test Experiment (created PAUSED)
    const expRes = await request(app.getHttpServer())
      .post('/api/v1/experiments')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        name: 'RSA Copy Split Test',
        controlCampaignId: googleControlCampaignId,
        treatmentCampaignId: googleTreatmentCampaignId,
        trafficSplitPct: 50,
        hypothesis: 'Urgency headline increases CVR by 12%',
      })
      .expect(201);
    const exp = ExperimentItemSchema.parse(expRes.body);
    expect(exp.status).toBe('PAUSED');

    const listExpRes = await request(app.getHttpServer())
      .get(`/api/v1/experiments?accountId=${googleAccountId}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(ExperimentsListResponseSchema.parse(listExpRes.body).data.length).toBe(1);
  });
});
