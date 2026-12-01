import {
  ApiErrorResponseSchema,
  AuditLogResponseSchema,
  DraftDetailSchema,
  DraftSummarySchema,
  DraftValidateResponseSchema,
  GuardrailsListResponseSchema,
  PublishDraftResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Safe Write Path: Drafts, Guardrails, Entity Control & Audit (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleAccountId: string;
  let metaAccountId: string;
  let metaCampaignId: string;
  let metaAdGroupId: string;
  let metaAdId: string;

  const authHeader = 'Bearer test-write-token';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-write-token';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const syncService = app.get(SyncService);

    const { googleConnection, metaConnection } = await syncService.ensureDemoEnvironment();
    await prisma.campaign.deleteMany({
      where: {
        OR: [
          { externalId: { startsWith: 'google-mock-' } },
          { externalId: { startsWith: 'meta-mock-' } },
        ],
      },
    });
    await prisma.syncRun.updateMany({
      where: {
        connectionId: { in: [googleConnection.id, metaConnection.id] },
        status: 'RUNNING',
      },
      data: { status: 'FAILED', error: 'Cleaned up before write-path e2e' },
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

    const metaCampaign = await prisma.campaign.findFirst({
      where: { accountId: metaAccountId },
      include: { adGroups: { include: { ads: true } } },
    });
    metaCampaignId = metaCampaign!.id;
    metaAdGroupId = metaCampaign!.adGroups[0]!.id;
    metaAdId = metaCampaign!.adGroups[0]!.ads[0]!.id;
  });

  afterAll(async () => {
    await prisma.campaign.deleteMany({
      where: { externalId: { startsWith: 'google-mock-' } },
    });
    await prisma.creative.deleteMany({
      where: {
        OR: [
          { name: 'Winter Hook v3' },
          { externalId: { startsWith: 'google-mock-' } },
        ],
      },
    });
    await prisma.draft.deleteMany({
      where: { accountId: { in: [googleAccountId, metaAccountId] } },
    });
    await app.close();
  });

  it('enforces Draft -> Guardrail Block -> Fix (version lock) -> Validate -> Approve -> Publish PAUSED (idempotent) -> Explicit Activate -> Budget Guardrails -> Audit Log', async () => {
    // 1. Create Google Search campaign draft with oversized $80 budget (> $50 default cap)
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .set('X-Actor', 'marketing-lead')
      .set('x-request-id', 'req-draft-flow-1')
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: {
          platform: 'GOOGLE',
          name: 'Winter Sale - Search',
          dailyBudgetMicros: '80000000',
          currency: 'USD',
          bidding: { strategy: 'MAXIMIZE_CONVERSIONS' },
          adGroups: [
            {
              name: 'Winter Jackets',
              ads: [
                {
                  type: 'RSA',
                  headlines: ['Winter Jackets', 'Up to 40% Off', 'Free Delivery'],
                  descriptions: ['Shop warm jackets today.', 'Order now, delivered fast.'],
                  finalUrl: 'https://example.com/winter',
                },
              ],
            },
          ],
        },
      })
      .expect(201);

    const createdDraft = DraftSummarySchema.parse(createRes.body);
    expect(createdDraft.status).toBe('DRAFT');
    expect(createdDraft.version).toBe(1);
    expect(createdDraft.createdBy).toBe('marketing-lead');

    // 2. Validate oversized budget -> 422 GUARDRAIL_BLOCKED + audited as BLOCKED
    const blockedValidateRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/validate`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'marketing-lead')
      .set('x-request-id', 'req-draft-blocked-1')
      .expect(422);

    const blockedErr = ApiErrorResponseSchema.parse(blockedValidateRes.body);
    expect(blockedErr.code).toBe('GUARDRAIL_BLOCKED');
    expect(blockedErr.details?.['rule']).toBe('maxDailyBudget');

    // 3. Stale version edit -> 409 VERSION_CONFLICT (version was incremented to 2 by failed validate)
    const conflictRes = await request(app.getHttpServer())
      .patch(`/api/v1/drafts/${createdDraft.id}`)
      .set('Authorization', authHeader)
      .send({ version: 1, payload: { name: 'Stale edit' } })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(conflictRes.body).code).toBe('VERSION_CONFLICT');

    // 4. Fix budget to $25 (25_000_000 micros) with current version 2
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drafts/${createdDraft.id}`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'marketing-lead')
      .send({
        version: 2,
        payload: {
          platform: 'GOOGLE',
          name: 'Winter Sale - Search',
          dailyBudgetMicros: '25000000',
          currency: 'USD',
          bidding: { strategy: 'MAXIMIZE_CONVERSIONS' },
          adGroups: [
            {
              name: 'Winter Jackets',
              ads: [
                {
                  type: 'RSA',
                  headlines: ['Winter Jackets', 'Up to 40% Off', 'Free Delivery'],
                  descriptions: ['Shop warm jackets today.', 'Order now, delivered fast.'],
                  finalUrl: 'https://example.com/winter',
                },
              ],
            },
          ],
        },
      })
      .expect(200);
    const patched = DraftDetailSchema.parse(patchRes.body);
    expect(patched.version).toBe(3);

    // 5. Validate fixed draft -> 200 VALIDATED
    const validRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/validate`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'marketing-lead')
      .expect(200);
    const validated = DraftValidateResponseSchema.parse(validRes.body);
    expect(validated.status).toBe('VALIDATED');
    expect(validated.valid).toBe(true);
    expect(validated.guardrail.passed).toBe(true);

    // 6. Attempt publish before approval -> 409 INVALID_STATE
    const unapprovedPub = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: validated.version })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(unapprovedPub.body).code).toBe('INVALID_STATE');

    // 7. Approve draft -> 200 APPROVED
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/approve`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'head-of-growth')
      .send({ version: validated.version, note: 'Approved for winter launch' })
      .expect(200);
    const approved = DraftDetailSchema.parse(approveRes.body);
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvedBy).toBe('head-of-growth');

    // 8. Publish draft -> 200 PUBLISHED in PAUSED state
    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/publish`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'marketing-lead')
      .send({ version: approved.version })
      .expect(200);
    const published = PublishDraftResponseSchema.parse(pubRes.body);
    expect(published.status).toBe('PUBLISHED');
    expect(published.platformStatus).toBe('PAUSED');
    expect(published.campaignId).not.toBeNull();

    // 9. Idempotent repeat publish returns exact same externalRef & campaignId
    const pubRepeat = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${createdDraft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: published.version })
      .expect(200);
    const publishedAgain = PublishDraftResponseSchema.parse(pubRepeat.body);
    expect(publishedAgain.externalRef).toBe(published.externalRef);
    expect(publishedAgain.campaignId).toBe(published.campaignId);

    const campaignId = published.campaignId!;

    // 10. Activate without confirm:true -> 422 GUARDRAIL_BLOCKED
    await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${campaignId}/activate`)
      .set('Authorization', authHeader)
      .send({ confirm: false })
      .expect(422);

    // 11. Activate with confirm:true -> 200 ACTIVE + draft becomes ACTIVATED
    const activateRes = await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${campaignId}/activate`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'head-of-growth')
      .send({ confirm: true, reason: 'Launch confirmed' })
      .expect(200);
    expect(activateRes.body.status).toBe('ACTIVE');

    const finalDraftRes = await request(app.getHttpServer())
      .get(`/api/v1/drafts/${createdDraft.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(DraftDetailSchema.parse(finalDraftRes.body).status).toBe('ACTIVATED');

    // 12. Budget update +60% ($25 -> $40) -> 422 GUARDRAIL_BLOCKED (maxChangePct = 20%)
    const blockedBudget = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${campaignId}/budget`)
      .set('Authorization', authHeader)
      .send({ dailyBudgetMicros: '40000000', currency: 'USD', reason: 'Aggressive scale' })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedBudget.body).code).toBe('GUARDRAIL_BLOCKED');

    // 13. Budget update +12% ($25 -> $28) -> 200 SUCCESS
    const okBudget = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${campaignId}/budget`)
      .set('Authorization', authHeader)
      .send({ dailyBudgetMicros: '28000000', currency: 'USD', reason: 'Controlled scale' })
      .expect(200);
    expect(okBudget.body.dailyBudgetMicros).toBe('28000000');

    // 14. Verify Google negative keywords CRUD & Meta 422 NOT_SUPPORTED
    const addNeg = await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${campaignId}/negative-keywords`)
      .set('Authorization', authHeader)
      .send({
        keywords: [{ text: 'free', matchType: 'PHRASE' }],
        source: 'search_term_report',
      })
      .expect(201);
    const negId = addNeg.body.data[0].id as string;

    const listNeg = await request(app.getHttpServer())
      .get(`/api/v1/campaigns/${campaignId}/negative-keywords`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(listNeg.body.data.some((n: { id: string }) => n.id === negId)).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/campaigns/${campaignId}/negative-keywords/${negId}`)
      .set('Authorization', authHeader)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${metaCampaignId}/negative-keywords`)
      .set('Authorization', authHeader)
      .send({ keywords: [{ text: 'free', matchType: 'PHRASE' }] })
      .expect(422);

    // 15. Verify audit_log contains SUCCESS and BLOCKED entries with before/after snapshots
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?entityId=${campaignId}`)
      .set('Authorization', authHeader)
      .expect(200);
    const auditParsed = AuditLogResponseSchema.parse(auditRes.body);

    expect(auditParsed.data.some((e) => e.action === 'draft.publish' && e.outcome === 'SUCCESS')).toBe(true);
    expect(auditParsed.data.some((e) => e.action === 'campaign.activate' && e.outcome === 'BLOCKED')).toBe(true);
    expect(auditParsed.data.some((e) => e.action === 'campaign.activate' && e.outcome === 'SUCCESS')).toBe(true);
    expect(auditParsed.data.some((e) => e.action === 'budget.update' && e.outcome === 'BLOCKED')).toBe(true);
    const budgetOkAudit = auditParsed.data.find(
      (e) => e.action === 'budget.update' && e.outcome === 'SUCCESS',
    );
    expect(budgetOkAudit?.before).toEqual({ dailyBudgetMicros: '25000000' });
    expect(budgetOkAudit?.after).toEqual({ dailyBudgetMicros: '28000000' });
  });

  it('supports Draft reject, Meta AdSet targeting & Ad pause, Creatives library, and Guardrails GET/PUT', async () => {
    // Reject draft flow
    const dRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        kind: 'CAMPAIGN',
        payload: { name: 'Rejected Campaign', objective: 'OUTCOME_SALES', dailyBudgetMicros: '15000000' },
      })
      .expect(201);
    const rejectRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${dRes.body.id}/reject`)
      .set('Authorization', authHeader)
      .send({ version: 1, reason: 'Creative needs updated copy' })
      .expect(200);
    expect(DraftDetailSchema.parse(rejectRes.body).status).toBe('REJECTED');

    // Meta AdSet targeting update & Ad pause
    const targetRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaAdGroupId}/targeting`)
      .set('Authorization', authHeader)
      .send({
        targeting: { ageMin: 25, ageMax: 44, geo: ['BD'], placements: ['instagram_reels'] },
        reason: 'Focus on top-performing placement',
      })
      .expect(200);
    expect(targetRes.body.targeting.placements).toEqual(['instagram_reels']);

    const pauseAd = await request(app.getHttpServer())
      .patch(`/api/v1/ads/${metaAdId}/status`)
      .set('Authorization', authHeader)
      .send({ status: 'PAUSED', reason: 'Creative fatigue detected' })
      .expect(200);
    expect(pauseAd.body.status).toBe('PAUSED');

    // Register a new creative
    const crRes = await request(app.getHttpServer())
      .post('/api/v1/creatives')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        type: 'VIDEO',
        name: 'Winter Hook v3',
        headline: 'Winter Drop',
        callToAction: 'SHOP_NOW',
      })
      .expect(201);
    expect(crRes.body.name).toBe('Winter Hook v3');

    // Guardrails GET & PUT
    const gList = await request(app.getHttpServer())
      .get('/api/v1/guardrails')
      .set('Authorization', authHeader)
      .expect(200);
    const parsedPolicies = GuardrailsListResponseSchema.parse(gList.body);
    const globalPolicy = parsedPolicies.data.find((p) => p.scope === 'GLOBAL');
    expect(globalPolicy).toBeDefined();

    await request(app.getHttpServer())
      .put(`/api/v1/guardrails/${globalPolicy!.id}`)
      .set('Authorization', authHeader)
      .send({
        currency: 'USD',
        maxDailyBudgetMicros: '50000000',
        maxChangePct: 20,
        requireApproval: true,
        requireActivateConfirm: true,
        enabled: true,
      })
      .expect(200);
  });
});
