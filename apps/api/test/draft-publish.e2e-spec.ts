import { randomUUID } from 'crypto';
import {
  ApiErrorResponseSchema,
  AuditLogResponseSchema,
  DraftDetailSchema,
  DraftSummarySchema,
  DraftValidateResponseSchema,
  ExchangeRateItemSchema,
  ExchangeRatesListResponseSchema,
  GuardrailPolicyItemSchema,
  PublishDraftResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AdapterFactory } from '../src/adapters/adapter.factory';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PlatformValidationError } from '../src/common/errors/adpilot.error';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Draft Publish Characterization (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleAccountId: string;
  let metaAccountId: string;

  let originalGlobalPolicy: {
    id: string;
    currency: string;
    maxDailyBudgetMicros: bigint;
    maxLifetimeBudgetMicros: bigint | null;
    maxChangePct: number;
    requireApproval: boolean;
    requireActivateConfirm: boolean;
    enabled: boolean;
  } | null = null;

  const createdDraftIds: string[] = [];
  const createdPolicyIds: string[] = [];

  const authHeader = 'Bearer test-draft-publish-token';
  const runPrefix = `dp-${randomUUID().slice(0, 8)}`;

  function buildGoogleCampaignPayload(name: string, dailyBudgetMicros = '30000000') {
    return {
      platform: 'GOOGLE',
      name,
      dailyBudgetMicros,
      currency: 'USD',
      bidding: { strategy: 'MAXIMIZE_CONVERSIONS' },
      adGroups: [
        {
          name: `${name} AdGroup`,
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
    };
  }

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-draft-publish-token';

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
      data: { status: 'FAILED', error: 'Cleaned up before draft-publish e2e' },
    });

    await syncService.runSync({
      connectionId: googleConnection.id,
      jobs: ['ACCOUNTS', 'STRUCTURE'],
    });
    await syncService.runSync({
      connectionId: metaConnection.id,
      jobs: ['ACCOUNTS', 'STRUCTURE'],
    });

    const globalPolicy = await prisma.guardrailPolicy.findFirst({
      where: { scope: 'GLOBAL' },
    });
    if (globalPolicy) {
      originalGlobalPolicy = {
        id: globalPolicy.id,
        currency: globalPolicy.currency,
        maxDailyBudgetMicros: globalPolicy.maxDailyBudgetMicros,
        maxLifetimeBudgetMicros: globalPolicy.maxLifetimeBudgetMicros,
        maxChangePct: globalPolicy.maxChangePct,
        requireApproval: globalPolicy.requireApproval,
        requireActivateConfirm: globalPolicy.requireActivateConfirm,
        enabled: globalPolicy.enabled,
      };
      await prisma.guardrailPolicy.update({
        where: { id: globalPolicy.id },
        data: {
          currency: 'USD',
          maxDailyBudgetMicros: 50_000_000n,
          maxChangePct: 20,
          requireApproval: true,
          requireActivateConfirm: true,
          enabled: true,
        },
      });
    }

    const accounts = await prisma.adAccount.findMany({
      where: { connectionId: { in: [googleConnection.id, metaConnection.id] } },
    });
    googleAccountId = accounts.find((a) => a.platform === 'GOOGLE')!.id;
    metaAccountId = accounts.find((a) => a.platform === 'META')!.id;
  });

  afterAll(async () => {
    if (createdPolicyIds.length > 0) {
      await prisma.guardrailPolicy.deleteMany({ where: { id: { in: createdPolicyIds } } });
    }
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
        ],
      },
    });
    if (createdDraftIds.length > 0) {
      await prisma.draft.deleteMany({ where: { id: { in: createdDraftIds } } });
    }
    if (originalGlobalPolicy) {
      await prisma.guardrailPolicy.update({
        where: { id: originalGlobalPolicy.id },
        data: {
          currency: originalGlobalPolicy.currency,
          maxDailyBudgetMicros: originalGlobalPolicy.maxDailyBudgetMicros,
          maxLifetimeBudgetMicros: originalGlobalPolicy.maxLifetimeBudgetMicros,
          maxChangePct: originalGlobalPolicy.maxChangePct,
          requireApproval: originalGlobalPolicy.requireApproval,
          requireActivateConfirm: originalGlobalPolicy.requireActivateConfirm,
          enabled: originalGlobalPolicy.enabled,
        },
      });
    }
    await app.close();
  });

  it('rejects publishing DRAFT or VALIDATED drafts when requireApproval is true', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: buildGoogleCampaignPayload(`Unapproved ${runPrefix}`),
      })
      .expect(201);
    const created = DraftSummarySchema.parse(createRes.body);
    createdDraftIds.push(created.id);

    const draftPubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${created.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: created.version })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(draftPubRes.body).code).toBe('INVALID_STATE');

    const valRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${created.id}/validate`)
      .set('Authorization', authHeader)
      .expect(200);
    const validated = DraftValidateResponseSchema.parse(valRes.body);
    expect(validated.status).toBe('VALIDATED');

    const validatedPubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${created.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: validated.version })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(validatedPubRes.body).code).toBe('INVALID_STATE');
  });

  it('records an existing paused Meta campaign after a child fails and rejects republishing that draft', async () => {
    const created = DraftSummarySchema.parse((await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: metaAccountId,
        kind: 'CAMPAIGN',
        payload: {
          name: `Partial Meta ${runPrefix}`,
          platform: 'META',
          objective: 'OUTCOME_TRAFFIC',
          currency: 'USD',
          dailyBudgetMicros: '30000000',
        },
      })
      .expect(201)).body);
    createdDraftIds.push(created.id);
    const path = `/api/v1/drafts/${created.id}`;
    const validated = DraftValidateResponseSchema.parse((await request(app.getHttpServer())
      .post(`${path}/validate`)
      .set('Authorization', authHeader)
      .expect(200)).body);
    const approved = DraftDetailSchema.parse((await request(app.getHttpServer())
      .post(`${path}/approve`)
      .set('Authorization', authHeader)
      .send({ version: validated.version })
      .expect(200)).body);

    const externalRef = '1234567890';
    const failure = `Meta created paused campaign ${externalRef} before a child operation failed. Invalid ad set.`;
    const adapter = app.get(AdapterFactory).getAdapter('META', 'DEMO');
    const publish = jest.spyOn(adapter, 'publishCampaignTree').mockRejectedValueOnce(
      new PlatformValidationError(failure, { campaignExternalId: externalRef }),
    );
    try {
      await request(app.getHttpServer())
        .post(`${path}/publish`)
        .set('Authorization', authHeader)
        .send({ version: approved.version })
        .expect(422);

      const failed = DraftDetailSchema.parse((await request(app.getHttpServer())
        .get(path)
        .set('Authorization', authHeader)
        .expect(200)).body);
      expect(failed).toMatchObject({ status: 'FAILED', externalRef, publishedAt: null });
      const stored = await prisma.draft.findUniqueOrThrow({ where: { id: created.id } });
      expect(stored.externalRef).toBe(externalRef);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { draftId: created.id, action: 'draft.publish', outcome: 'FAILED' },
      });
      expect(audit.after).toMatchObject({ externalRef, platformStatusAtCreation: 'PAUSED' });

      await request(app.getHttpServer())
        .post(`${path}/publish`)
        .set('Authorization', authHeader)
        .send({ version: failed.version })
        .expect(409);
      expect(publish).toHaveBeenCalledTimes(1);

      // Older failed drafts only stored the campaign ID in the failure message.
      await prisma.draft.update({
        where: { id: created.id },
        data: {
          externalRef: null,
          errorMessage: `Check the provider for partially created or updated resources before creating a replacement. ${failure}`,
        },
      });
      const legacy = DraftDetailSchema.parse((await request(app.getHttpServer())
        .get(path)
        .set('Authorization', authHeader)
        .expect(200)).body);
      expect(legacy).toMatchObject({ status: 'FAILED', externalRef });
    } finally {
      publish.mockRestore();
    }
  });

  it('enforces publish-time budget re-check, PAUSED-first hierarchy, and idempotent republish', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: buildGoogleCampaignPayload(`Defense ${runPrefix}`, '30000000'),
      })
      .expect(201);
    const draft = DraftSummarySchema.parse(createRes.body);
    createdDraftIds.push(draft.id);

    const valRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/validate`)
      .set('Authorization', authHeader)
      .expect(200);
    const validated = DraftValidateResponseSchema.parse(valRes.body);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/approve`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'approver')
      .send({ version: validated.version, note: 'Looks good' })
      .expect(200);
    const approved = DraftDetailSchema.parse(appRes.body);
    expect(approved.status).toBe('APPROVED');

    // Tighten ACCOUNT-level guardrail policy after approval to verify defense-in-depth at publish time
    const policyRes = await request(app.getHttpServer())
      .post('/api/v1/guardrails')
      .set('Authorization', authHeader)
      .send({
        scope: 'ACCOUNT',
        platform: 'GOOGLE',
        accountId: googleAccountId,
        currency: 'USD',
        maxDailyBudgetMicros: '20000000',
        maxChangePct: 20,
        requireApproval: true,
        requireActivateConfirm: true,
        enabled: true,
      })
      .expect(201);
    const tempPolicy = GuardrailPolicyItemSchema.parse(policyRes.body);
    createdPolicyIds.push(tempPolicy.id);

    try {
      const blockedReqId = `${runPrefix}-pub-blocked`;
      const blockedRes = await request(app.getHttpServer())
        .post(`/api/v1/drafts/${draft.id}/publish`)
        .set('Authorization', authHeader)
        .set('x-request-id', blockedReqId)
        .send({ version: approved.version })
        .expect(422);
      expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

      const blockedAuditRes = await request(app.getHttpServer())
        .get(`/api/v1/audit-log?entityId=${encodeURIComponent(draft.id)}&limit=20`)
        .set('Authorization', authHeader)
        .expect(200);
      const blockedAudits = AuditLogResponseSchema.parse(blockedAuditRes.body).data;
      const blockedEntry = blockedAudits.find((e) => e.requestId === blockedReqId);
      expect(blockedEntry).toBeDefined();
      expect(blockedEntry?.action).toBe('draft.publish');
      expect(blockedEntry?.entityType).toBe('DRAFT');
      expect(blockedEntry?.outcome).toBe('BLOCKED');
      expect(blockedEntry?.draftId).toBe(draft.id);
    } finally {
      await prisma.guardrailPolicy.deleteMany({ where: { id: tempPolicy.id } });
    }

    const okReqId = `${runPrefix}-pub-ok`;
    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/publish`)
      .set('Authorization', authHeader)
      .set('x-request-id', okReqId)
      .send({ version: approved.version })
      .expect(200);
    const published = PublishDraftResponseSchema.parse(pubRes.body);
    expect(published.status).toBe('PUBLISHED');
    expect(published.platformStatus).toBe('PAUSED');
    expect(published.campaignId).not.toBeNull();

    const campaignId = published.campaignId!;
    const dbCampaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { adGroups: { include: { ads: true } } },
    });
    expect(dbCampaign?.status).toBe('PAUSED');
    expect(dbCampaign?.adGroups.length).toBeGreaterThan(0);
    for (const ag of dbCampaign!.adGroups) {
      expect(ag.status).toBe('PAUSED');
      for (const ad of ag.ads) {
        expect(ad.status).toBe('PAUSED');
      }
    }

    const pubAuditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?entityId=${encodeURIComponent(campaignId)}&limit=20`)
      .set('Authorization', authHeader)
      .expect(200);
    const pubAudits = AuditLogResponseSchema.parse(pubAuditRes.body).data;
    const pubEntry = pubAudits.find((e) => e.requestId === okReqId);
    expect(pubEntry).toBeDefined();
    expect(pubEntry?.action).toBe('draft.publish');
    expect(pubEntry?.outcome).toBe('SUCCESS');

    // Idempotent second publish
    const pubAgainRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: published.version })
      .expect(200);
    const publishedAgain = PublishDraftResponseSchema.parse(pubAgainRes.body);
    expect(publishedAgain.externalRef).toBe(published.externalRef);
    expect(publishedAgain.campaignId).toBe(published.campaignId);

    const campaignCount = await prisma.campaign.count({
      where: { accountId: googleAccountId, externalId: published.externalRef },
    });
    expect(campaignCount).toBe(1);
  });

  it('rejects publish with VERSION_CONFLICT on stale optimistic lock version', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', authHeader)
      .send({
        accountId: googleAccountId,
        kind: 'CAMPAIGN',
        payload: buildGoogleCampaignPayload(`VersionLock ${runPrefix}`, '25000000'),
      })
      .expect(201);
    const draft = DraftSummarySchema.parse(createRes.body);
    createdDraftIds.push(draft.id);

    const valRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/validate`)
      .set('Authorization', authHeader)
      .expect(200);
    const validated = DraftValidateResponseSchema.parse(valRes.body);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/approve`)
      .set('Authorization', authHeader)
      .send({ version: validated.version })
      .expect(200);
    const approved = DraftDetailSchema.parse(appRes.body);

    const conflictRes = await request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: approved.version + 99 })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(conflictRes.body).code).toBe('VERSION_CONFLICT');

    const publish = () => request(app.getHttpServer())
      .post(`/api/v1/drafts/${draft.id}/publish`)
      .set('Authorization', authHeader)
      .send({ version: approved.version });
    const concurrent = await Promise.all([publish(), publish()]);
    expect(concurrent.some((response) => response.status === 200)).toBe(true);
    expect(concurrent.every((response) => response.status === 200 || response.status === 409)).toBe(true);
    expect(await prisma.campaign.count({
      where: { accountId: googleAccountId, name: `VersionLock ${runPrefix}` },
    })).toBe(1);
  });

  it('keeps metaAccountId clean and available for account-scoped draft checks', async () => {
    expect(metaAccountId).toBeTruthy();
  });

  it('publishes BUDGET_CHANGE and STATUS_CHANGE drafts (including guardrail check & negative keywords) and manages exchange rates', async () => {
    // Find an existing synced Google campaign to target
    const targetCampaign = await prisma.campaign.findFirst({
      where: { accountId: googleAccountId },
      orderBy: { createdAt: 'asc' },
    });
    expect(targetCampaign).not.toBeNull();
    const initialBudget = targetCampaign!.dailyBudgetMicros ?? 20_000_000n;
    const validIncreasedBudget = ((initialBudget * 115n) / 100n).toString();
    const excessiveBudget = ((initialBudget * 160n) / 100n).toString();

    // Raise ACCOUNT maxDailyBudgetMicros high enough to test maxChangePct (±20%) on synced mock campaigns
    const accPolicyRes = await request(app.getHttpServer())
      .post('/api/v1/guardrails')
      .set('Authorization', authHeader)
      .send({
        scope: 'ACCOUNT',
        platform: 'GOOGLE',
        accountId: googleAccountId,
        currency: 'USD',
        maxDailyBudgetMicros: '500000000',
        maxChangePct: 20,
        requireApproval: true,
        requireActivateConfirm: true,
        enabled: true,
      })
      .expect(201);
    const accPolicy = GuardrailPolicyItemSchema.parse(accPolicyRes.body);
    createdPolicyIds.push(accPolicy.id);

    try {
      // 1. Oversized BUDGET_CHANGE draft should be blocked on validate (maxChangePct = 20%)
      const badBudgetCreate = await request(app.getHttpServer())
        .post('/api/v1/drafts')
        .set('Authorization', authHeader)
        .send({
          accountId: googleAccountId,
          kind: 'BUDGET_CHANGE',
          payload: {
            campaignId: targetCampaign!.id,
            dailyBudgetMicros: excessiveBudget,
            currency: 'USD',
          },
        })
        .expect(201);
      const badBudgetDraft = DraftSummarySchema.parse(badBudgetCreate.body);
      createdDraftIds.push(badBudgetDraft.id);

      const badValRes = await request(app.getHttpServer())
        .post(`/api/v1/drafts/${badBudgetDraft.id}/validate`)
        .set('Authorization', authHeader)
        .expect(422);
      expect(ApiErrorResponseSchema.parse(badValRes.body).code).toBe('GUARDRAIL_BLOCKED');

      // 2. Compliant +15% BUDGET_CHANGE draft validates, approves, publishes, and updates DB
      const goodBudgetCreate = await request(app.getHttpServer())
        .post('/api/v1/drafts')
        .set('Authorization', authHeader)
        .send({
          accountId: googleAccountId,
          kind: 'BUDGET_CHANGE',
          payload: {
            campaignId: targetCampaign!.id,
            dailyBudgetMicros: validIncreasedBudget,
            currency: 'USD',
          },
        })
        .expect(201);
      const goodBudgetDraft = DraftSummarySchema.parse(goodBudgetCreate.body);
      createdDraftIds.push(goodBudgetDraft.id);

      const goodVal = DraftValidateResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${goodBudgetDraft.id}/validate`)
            .set('Authorization', authHeader)
            .expect(200)
        ).body,
      );
      const goodApp = DraftDetailSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${goodBudgetDraft.id}/approve`)
            .set('Authorization', authHeader)
            .send({ version: goodVal.version })
            .expect(200)
        ).body,
      );
      const goodPub = PublishDraftResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${goodBudgetDraft.id}/publish`)
            .set('Authorization', authHeader)
            .send({ version: goodApp.version })
            .expect(200)
        ).body,
      );
      expect(goodPub.status).toBe('PUBLISHED');
      expect(goodPub.campaignId).toBe(targetCampaign!.id);

      const updatedCmp = await prisma.campaign.findUnique({ where: { id: targetCampaign!.id } });
      expect(updatedCmp?.dailyBudgetMicros?.toString()).toBe(validIncreasedBudget);

      // 3. STATUS_CHANGE ADD_NEGATIVE_KEYWORDS draft executes cleanly
      const negDraftCreate = await request(app.getHttpServer())
        .post('/api/v1/drafts')
        .set('Authorization', authHeader)
        .send({
          accountId: googleAccountId,
          kind: 'STATUS_CHANGE',
          payload: {
            campaignId: targetCampaign!.id,
            action: 'ADD_NEGATIVE_KEYWORDS',
            keywords: [{ text: `free ${runPrefix}`, matchType: 'PHRASE' }],
            source: 'search_term_report',
          },
        })
        .expect(201);
      const negDraft = DraftSummarySchema.parse(negDraftCreate.body);
      createdDraftIds.push(negDraft.id);

      const negVal = DraftValidateResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${negDraft.id}/validate`)
            .set('Authorization', authHeader)
            .expect(200)
        ).body,
      );
      const negApp = DraftDetailSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${negDraft.id}/approve`)
            .set('Authorization', authHeader)
            .send({ version: negVal.version })
            .expect(200)
        ).body,
      );
      const negPub = PublishDraftResponseSchema.parse(
        (
          await request(app.getHttpServer())
            .post(`/api/v1/drafts/${negDraft.id}/publish`)
            .set('Authorization', authHeader)
            .send({ version: negApp.version })
            .expect(200)
        ).body,
      );
      expect(negPub.status).toBe('PUBLISHED');
      const savedNeg = await prisma.negativeKeyword.findFirst({
        where: { campaignId: targetCampaign!.id, text: `free ${runPrefix}` },
      });
      expect(savedNeg).not.toBeNull();

      const targetKeyword = await prisma.keyword.findFirstOrThrow({
        where: { adGroup: { campaignId: targetCampaign!.id }, status: 'ACTIVE' },
      });
      const sameTextKeyword = await prisma.keyword.create({
        data: {
          adGroupId: targetKeyword.adGroupId,
          externalId: `duplicate-${runPrefix}`,
          text: targetKeyword.text,
          matchType: targetKeyword.matchType,
          status: 'ACTIVE',
        },
      });
      const createKeywordDraft = async (keywordId?: string) => {
        const created = await request(app.getHttpServer())
          .post('/api/v1/drafts')
          .set('Authorization', authHeader)
          .send({
            accountId: googleAccountId,
            kind: 'STATUS_CHANGE',
            payload: {
              campaignId: targetCampaign!.id,
              keywordId,
              keywordText: targetKeyword.text,
              status: 'PAUSED',
            },
          })
          .expect(201);
        const draft = DraftSummarySchema.parse(created.body);
        createdDraftIds.push(draft.id);
        const validated = await request(app.getHttpServer())
          .post(`/api/v1/drafts/${draft.id}/validate`)
          .set('Authorization', authHeader)
          .expect(200);
        const approved = await request(app.getHttpServer())
          .post(`/api/v1/drafts/${draft.id}/approve`)
          .set('Authorization', authHeader)
          .send({ version: DraftValidateResponseSchema.parse(validated.body).version })
          .expect(200);
        return DraftDetailSchema.parse(approved.body);
      };

      const ambiguous = await createKeywordDraft();
      await request(app.getHttpServer())
        .post(`/api/v1/drafts/${ambiguous.id}/publish`)
        .set('Authorization', authHeader)
        .send({ version: ambiguous.version })
        .expect(404);
      const exact = await createKeywordDraft(targetKeyword.id);
      const published = await request(app.getHttpServer())
        .post(`/api/v1/drafts/${exact.id}/publish`)
        .set('Authorization', authHeader)
        .send({ version: exact.version })
        .expect(200);
      expect(PublishDraftResponseSchema.parse(published.body).entityId).toBe(targetKeyword.id);
      expect(await prisma.keyword.findUnique({ where: { id: sameTextKeyword.id } }))
        .toMatchObject({ status: 'ACTIVE' });
      expect(await prisma.auditLog.findFirst({
        where: { draftId: exact.id, action: 'draft.publish', outcome: 'SUCCESS' },
      })).toMatchObject({ entityId: targetKeyword.id });
    } finally {
      await prisma.guardrailPolicy.deleteMany({ where: { id: accPolicy.id } });
      await prisma.campaign.update({
        where: { id: targetCampaign!.id },
        data: { dailyBudgetMicros: initialBudget },
      });
    }

    // 4. Exchange rates GET/PUT
    const putFx = await request(app.getHttpServer())
      .put('/api/v1/settings/exchange-rates')
      .set('Authorization', authHeader)
      .send({ fromCurrency: 'USD', toCurrency: 'BDT', rateMicros: '121500000' })
      .expect(200);
    expect(ExchangeRateItemSchema.parse(putFx.body).rateMicros).toBe('121500000');

    const getFx = await request(app.getHttpServer())
      .get('/api/v1/settings/exchange-rates')
      .set('Authorization', authHeader)
      .expect(200);
    const fxList = ExchangeRatesListResponseSchema.parse(getFx.body);
    expect(fxList.data.some((r) => r.fromCurrency === 'USD' && r.rateMicros === '121500000')).toBe(
      true,
    );
  });
});
