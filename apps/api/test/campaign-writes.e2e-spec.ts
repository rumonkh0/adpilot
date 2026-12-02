import { randomUUID } from 'crypto';
import {
  ApiErrorResponseSchema,
  AuditLogItem,
  AuditLogResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('CampaignsService Write Path Characterization (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let syncService: SyncService;
  let googleConnectionId: string;
  let metaConnectionId: string;
  let googleAccountId: string;
  let googleCurrency: string;
  let metaAccountId: string;
  let googleCampaignId: string;
  let googleBudgetCampaignId: string;
  let googleBudgetCampaignInitialMicros: bigint;
  let googleAdGroupId: string;
  let metaCampaignId: string;
  let metaAdGroupId: string;
  let metaBudgetAdGroupId: string;
  let metaBudgetAdGroupInitialMicros: bigint;
  let metaAdId: string;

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

  const createdKeywordIds: string[] = [];
  const createdCreativeIds: string[] = [];

  const authHeader = 'Bearer test-campaign-writes-token';
  const runPrefix = `char-${randomUUID().slice(0, 8)}`;

  function reqId(label: string): string {
    return `${runPrefix}-${label}`;
  }

  async function findAuditByRequestId(entityId: string, requestId: string): Promise<AuditLogItem> {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?entityId=${encodeURIComponent(entityId)}&limit=50`)
      .set('Authorization', authHeader)
      .expect(200);
    const parsed = AuditLogResponseSchema.parse(res.body);
    const match = parsed.data.find((entry) => entry.requestId === requestId);
    expect(match).toBeDefined();
    return match!;
  }

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-campaign-writes-token';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    syncService = app.get(SyncService);

    const { googleConnection, metaConnection } = await syncService.ensureDemoEnvironment();
    googleConnectionId = googleConnection.id;
    metaConnectionId = metaConnection.id;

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
        connectionId: { in: [googleConnectionId, metaConnectionId] },
        status: 'RUNNING',
      },
      data: { status: 'FAILED', error: 'Cleaned up before campaign-writes e2e' },
    });

    await syncService.runSync({
      connectionId: googleConnectionId,
      jobs: ['ACCOUNTS', 'STRUCTURE'],
    });
    await syncService.runSync({
      connectionId: metaConnectionId,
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
      where: { connectionId: { in: [googleConnectionId, metaConnectionId] } },
    });
    const googleAccount = accounts.find((a) => a.platform === 'GOOGLE')!;
    const metaAccount = accounts.find((a) => a.platform === 'META')!;
    googleAccountId = googleAccount.id;
    googleCurrency = googleAccount.currency;
    metaAccountId = metaAccount.id;

    const googleCampaigns = await prisma.campaign.findMany({
      where: { accountId: googleAccountId },
      include: { adGroups: true },
      orderBy: { name: 'asc' },
    });
    const googlePrimary = googleCampaigns.find((c) => c.adGroups.length > 0)!;
    googleCampaignId = googlePrimary.id;
    googleAdGroupId = googlePrimary.adGroups[0]!.id;

    const googleBudgetCamp = googleCampaigns.find(
      (c) =>
        c.dailyBudgetMicros !== null &&
        c.dailyBudgetMicros >= 10_000_000n &&
        c.dailyBudgetMicros <= 45_000_000n,
    )!;
    expect(googleBudgetCamp).toBeDefined();
    googleBudgetCampaignId = googleBudgetCamp.id;
    googleBudgetCampaignInitialMicros = googleBudgetCamp.dailyBudgetMicros!;

    const metaCampaigns = await prisma.campaign.findMany({
      where: { accountId: metaAccountId },
      include: { adGroups: { include: { ads: true } } },
      orderBy: { name: 'asc' },
    });
    const metaPrimary = metaCampaigns.find(
      (c) => c.adGroups.length > 0 && c.adGroups[0]!.ads.length > 0,
    )!;
    metaCampaignId = metaPrimary.id;
    metaAdGroupId = metaPrimary.adGroups[0]!.id;
    metaAdId = metaPrimary.adGroups[0]!.ads[0]!.id;

    const metaBudgetGroup = metaCampaigns
      .flatMap((c) => c.adGroups)
      .find(
        (ag) =>
          ag.dailyBudgetMicros !== null &&
          ag.dailyBudgetMicros >= 10_000_000n &&
          ag.dailyBudgetMicros <= 45_000_000n,
      )!;
    expect(metaBudgetGroup).toBeDefined();
    metaBudgetAdGroupId = metaBudgetGroup.id;
    metaBudgetAdGroupInitialMicros = metaBudgetGroup.dailyBudgetMicros!;
  });

  afterAll(async () => {
    if (createdKeywordIds.length > 0) {
      await prisma.keyword.deleteMany({ where: { id: { in: createdKeywordIds } } });
    }
    if (createdCreativeIds.length > 0) {
      await prisma.creative.deleteMany({ where: { id: { in: createdCreativeIds } } });
    }
    await prisma.negativeKeyword.deleteMany({
      where: { campaignId: googleCampaignId, text: 'char-neg-free' },
    });

    // Re-sync demo structures so mutated entity fields return to baseline
    await syncService.runSync({
      connectionId: googleConnectionId,
      jobs: ['STRUCTURE'],
    });
    await syncService.runSync({
      connectionId: metaConnectionId,
      jobs: ['STRUCTURE'],
    });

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

  it('characterizes campaign status updates (PAUSED, BLOCKED activation without confirm, ACTIVE with confirm)', async () => {
    const pauseReq = reqId('cmp-pause');
    const pauseRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/status`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'char-tester')
      .set('x-request-id', pauseReq)
      .send({ status: 'PAUSED', reason: 'char test pause' })
      .expect(200);
    expect(pauseRes.body).toEqual({ id: googleCampaignId, status: 'PAUSED' });

    const pausedDb = await prisma.campaign.findUnique({ where: { id: googleCampaignId } });
    expect(pausedDb?.status).toBe('PAUSED');
    const pauseAudit = await findAuditByRequestId(googleCampaignId, pauseReq);
    expect(pauseAudit.action).toBe('status.update');
    expect(pauseAudit.entityType).toBe('CAMPAIGN');
    expect(pauseAudit.outcome).toBe('SUCCESS');
    expect(pauseAudit.after).toEqual({ status: 'PAUSED' });

    const blockedReq = reqId('cmp-act-blocked');
    const blockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/status`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'char-tester')
      .set('x-request-id', blockedReq)
      .send({ status: 'ACTIVE' })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedAudit = await findAuditByRequestId(googleCampaignId, blockedReq);
    expect(blockedAudit.action).toBe('status.update');
    expect(blockedAudit.entityType).toBe('CAMPAIGN');
    expect(blockedAudit.outcome).toBe('BLOCKED');

    const actReq = reqId('cmp-act-ok');
    const actRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/status`)
      .set('Authorization', authHeader)
      .set('X-Actor', 'char-tester')
      .set('x-request-id', actReq)
      .send({ status: 'ACTIVE', confirm: true, reason: 'char test activate' })
      .expect(200);
    expect(actRes.body).toEqual({ id: googleCampaignId, status: 'ACTIVE' });

    const actAudit = await findAuditByRequestId(googleCampaignId, actReq);
    expect(actAudit.action).toBe('status.update');
    expect(actAudit.outcome).toBe('SUCCESS');
    expect(actAudit.before).toEqual({ status: 'PAUSED' });
    expect(actAudit.after).toEqual({ status: 'ACTIVE' });
  });

  it('characterizes campaign budget updates (BLOCKED over cap and SUCCESS within guardrails)', async () => {
    const blockedReq = reqId('cmp-budget-blocked');
    const blockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleBudgetCampaignId}/budget`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedReq)
      .send({ dailyBudgetMicros: '90000000', currency: googleCurrency, reason: 'over cap' })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedAudit = await findAuditByRequestId(googleBudgetCampaignId, blockedReq);
    expect(blockedAudit.action).toBe('budget.update');
    expect(blockedAudit.entityType).toBe('CAMPAIGN');
    expect(blockedAudit.outcome).toBe('BLOCKED');

    const proposedMicros = ((googleBudgetCampaignInitialMicros * 105n) / 100n).toString();
    const okReq = reqId('cmp-budget-ok');
    const okRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleBudgetCampaignId}/budget`)
      .set('Authorization', authHeader)
      .set('x-request-id', okReq)
      .send({ dailyBudgetMicros: proposedMicros, currency: googleCurrency, reason: 'safe +5%' })
      .expect(200);
    expect(okRes.body).toEqual({
      id: googleBudgetCampaignId,
      dailyBudgetMicros: proposedMicros,
      lifetimeBudgetMicros: null,
      currency: googleCurrency,
    });

    const dbCamp = await prisma.campaign.findUnique({ where: { id: googleBudgetCampaignId } });
    expect(dbCamp?.dailyBudgetMicros?.toString()).toBe(proposedMicros);

    const okAudit = await findAuditByRequestId(googleBudgetCampaignId, okReq);
    expect(okAudit.action).toBe('budget.update');
    expect(okAudit.entityType).toBe('CAMPAIGN');
    expect(okAudit.outcome).toBe('SUCCESS');
    expect(okAudit.before).toEqual({
      dailyBudgetMicros: googleBudgetCampaignInitialMicros.toString(),
    });
    expect(okAudit.after).toEqual({
      dailyBudgetMicros: proposedMicros,
    });
  });

  it('characterizes campaign schedule updates', async () => {
    const reqHeader = reqId('cmp-schedule');
    const schedule = [{ dayOfWeek: 'MON', startHour: 9, endHour: 17 }];
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/schedule`)
      .set('Authorization', authHeader)
      .set('x-request-id', reqHeader)
      .send({ schedule, reason: 'business hours' })
      .expect(200);
    expect(res.body.id).toBe(googleCampaignId);
    expect(res.body.adSchedule).toEqual(schedule);

    const dbCamp = await prisma.campaign.findUnique({ where: { id: googleCampaignId } });
    expect(dbCamp?.adSchedule).toEqual(schedule);

    const audit = await findAuditByRequestId(googleCampaignId, reqHeader);
    expect(audit.action).toBe('schedule.update');
    expect(audit.entityType).toBe('CAMPAIGN');
    expect(audit.outcome).toBe('SUCCESS');
    expect(audit.after).toEqual({ adSchedule: schedule });
  });

  it('characterizes campaign bidding updates (BLOCKED and SUCCESS)', async () => {
    const blockedReq = reqId('cmp-bidding-blocked');
    const blockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/bidding`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedReq)
      .send({
        strategy: 'TARGET_CPA',
        targetCpaMicros: '80000000',
        currency: googleCurrency,
        reason: 'too high cpa',
      })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedAudit = await findAuditByRequestId(googleCampaignId, blockedReq);
    expect(blockedAudit.action).toBe('bidding.update');
    expect(blockedAudit.entityType).toBe('CAMPAIGN');
    expect(blockedAudit.outcome).toBe('BLOCKED');

    const okReq = reqId('cmp-bidding-ok');
    const okRes = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/bidding`)
      .set('Authorization', authHeader)
      .set('x-request-id', okReq)
      .send({
        strategy: 'TARGET_CPA',
        targetCpaMicros: '12000000',
        currency: googleCurrency,
        reason: 'cpa target',
      })
      .expect(200);
    expect(okRes.body.id).toBe(googleCampaignId);
    expect(okRes.body.biddingStrategy).toBe('TARGET_CPA');

    const dbCamp = await prisma.campaign.findUnique({ where: { id: googleCampaignId } });
    expect(dbCamp?.biddingStrategy).toBe('TARGET_CPA');

    const okAudit = await findAuditByRequestId(googleCampaignId, okReq);
    expect(okAudit.action).toBe('bidding.update');
    expect(okAudit.entityType).toBe('CAMPAIGN');
    expect(okAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes ad group status updates (PAUSED, BLOCKED activation, ACTIVE)', async () => {
    const pauseReq = reqId('ag-pause');
    const pauseRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${googleAdGroupId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', pauseReq)
      .send({ status: 'PAUSED', reason: 'pause ad group' })
      .expect(200);
    expect(pauseRes.body).toEqual({ id: googleAdGroupId, status: 'PAUSED' });

    const pauseAudit = await findAuditByRequestId(googleAdGroupId, pauseReq);
    expect(pauseAudit.action).toBe('status.update');
    expect(pauseAudit.entityType).toBe('AD_GROUP');
    expect(pauseAudit.outcome).toBe('SUCCESS');

    const blockedReq = reqId('ag-act-blocked');
    const blockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${googleAdGroupId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedReq)
      .send({ status: 'ACTIVE' })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedAudit = await findAuditByRequestId(googleAdGroupId, blockedReq);
    expect(blockedAudit.action).toBe('status.update');
    expect(blockedAudit.entityType).toBe('AD_GROUP');
    expect(blockedAudit.outcome).toBe('BLOCKED');

    const actReq = reqId('ag-act-ok');
    const actRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${googleAdGroupId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', actReq)
      .send({ status: 'ACTIVE', confirm: true, reason: 'reactivate ad group' })
      .expect(200);
    expect(actRes.body).toEqual({ id: googleAdGroupId, status: 'ACTIVE' });

    const actAudit = await findAuditByRequestId(googleAdGroupId, actReq);
    expect(actAudit.outcome).toBe('SUCCESS');
    expect(actAudit.entityType).toBe('AD_GROUP');
  });

  it('characterizes ad group budget and bid updates (BLOCKED budget, BLOCKED bid, SUCCESS)', async () => {
    const blockedBudgetReq = reqId('ag-budget-blocked');
    const blockedBudgetRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaBudgetAdGroupId}/budget`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedBudgetReq)
      .send({ dailyBudgetMicros: '90000000', currency: googleCurrency })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedBudgetRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedBudgetAudit = await findAuditByRequestId(metaBudgetAdGroupId, blockedBudgetReq);
    expect(blockedBudgetAudit.action).toBe('budget.update');
    expect(blockedBudgetAudit.entityType).toBe('AD_GROUP');
    expect(blockedBudgetAudit.outcome).toBe('BLOCKED');

    const blockedBidReq = reqId('ag-bid-blocked');
    const blockedBidRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaBudgetAdGroupId}/budget`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedBidReq)
      .send({ bidAmountMicros: '90000000', currency: googleCurrency })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedBidRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedBidAudit = await findAuditByRequestId(metaBudgetAdGroupId, blockedBidReq);
    expect(blockedBidAudit.action).toBe('budget.update');
    expect(blockedBidAudit.entityType).toBe('AD_GROUP');
    expect(blockedBidAudit.outcome).toBe('BLOCKED');

    const proposedBudget = ((metaBudgetAdGroupInitialMicros * 105n) / 100n).toString();
    const okReq = reqId('ag-budget-ok');
    const okRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaBudgetAdGroupId}/budget`)
      .set('Authorization', authHeader)
      .set('x-request-id', okReq)
      .send({
        dailyBudgetMicros: proposedBudget,
        bidAmountMicros: '2000000',
        currency: googleCurrency,
        reason: 'adjust budget & bid',
      })
      .expect(200);
    expect(okRes.body).toEqual({
      id: metaBudgetAdGroupId,
      dailyBudgetMicros: proposedBudget,
      lifetimeBudgetMicros: null,
      bidAmountMicros: '2000000',
      currency: googleCurrency,
    });

    const dbAg = await prisma.adGroup.findUnique({ where: { id: metaBudgetAdGroupId } });
    expect(dbAg?.dailyBudgetMicros?.toString()).toBe(proposedBudget);
    expect(dbAg?.bidAmountMicros?.toString()).toBe('2000000');

    const okAudit = await findAuditByRequestId(metaBudgetAdGroupId, okReq);
    expect(okAudit.action).toBe('budget.update');
    expect(okAudit.entityType).toBe('AD_GROUP');
    expect(okAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes ad group schedule and targeting updates', async () => {
    const schedReq = reqId('ag-schedule');
    const schedule = [{ dayOfWeek: 'TUE', startHour: 10, endHour: 18 }];
    const schedRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaAdGroupId}/schedule`)
      .set('Authorization', authHeader)
      .set('x-request-id', schedReq)
      .send({ schedule, reason: 'peak hours' })
      .expect(200);
    expect(schedRes.body).toEqual({ id: metaAdGroupId, adSchedule: schedule });

    const schedAudit = await findAuditByRequestId(metaAdGroupId, schedReq);
    expect(schedAudit.action).toBe('schedule.update');
    expect(schedAudit.entityType).toBe('AD_GROUP');
    expect(schedAudit.outcome).toBe('SUCCESS');

    const targetReq = reqId('ag-targeting');
    const targeting = { ageMin: 22, ageMax: 45, geo: ['BD'] };
    const targetRes = await request(app.getHttpServer())
      .patch(`/api/v1/ad-groups/${metaAdGroupId}/targeting`)
      .set('Authorization', authHeader)
      .set('x-request-id', targetReq)
      .send({ targeting, reason: 'refine audience' })
      .expect(200);
    expect(targetRes.body).toEqual({ id: metaAdGroupId, targeting });

    const targetAudit = await findAuditByRequestId(metaAdGroupId, targetReq);
    expect(targetAudit.action).toBe('targeting.update');
    expect(targetAudit.entityType).toBe('AD_GROUP');
    expect(targetAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes ad status updates (PAUSED, BLOCKED activation, ACTIVE)', async () => {
    const pauseReq = reqId('ad-pause');
    const pauseRes = await request(app.getHttpServer())
      .patch(`/api/v1/ads/${metaAdId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', pauseReq)
      .send({ status: 'PAUSED', reason: 'pause ad' })
      .expect(200);
    expect(pauseRes.body).toEqual({ id: metaAdId, status: 'PAUSED' });

    const pauseAudit = await findAuditByRequestId(metaAdId, pauseReq);
    expect(pauseAudit.action).toBe('status.update');
    expect(pauseAudit.entityType).toBe('AD');
    expect(pauseAudit.outcome).toBe('SUCCESS');

    const blockedReq = reqId('ad-act-blocked');
    const blockedRes = await request(app.getHttpServer())
      .patch(`/api/v1/ads/${metaAdId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', blockedReq)
      .send({ status: 'ACTIVE' })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(blockedRes.body).code).toBe('GUARDRAIL_BLOCKED');

    const blockedAudit = await findAuditByRequestId(metaAdId, blockedReq);
    expect(blockedAudit.action).toBe('status.update');
    expect(blockedAudit.entityType).toBe('AD');
    expect(blockedAudit.outcome).toBe('BLOCKED');

    const actReq = reqId('ad-act-ok');
    const actRes = await request(app.getHttpServer())
      .patch(`/api/v1/ads/${metaAdId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', actReq)
      .send({ status: 'ACTIVE', confirm: true, reason: 'reactivate ad' })
      .expect(200);
    expect(actRes.body).toEqual({ id: metaAdId, status: 'ACTIVE' });

    const actAudit = await findAuditByRequestId(metaAdId, actReq);
    expect(actAudit.action).toBe('status.update');
    expect(actAudit.entityType).toBe('AD');
    expect(actAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes keyword add (Google SUCCESS, Meta NOT_SUPPORTED) and keyword status update', async () => {
    const addReq = reqId('kw-add');
    const addRes = await request(app.getHttpServer())
      .post(`/api/v1/ad-groups/${googleAdGroupId}/keywords`)
      .set('Authorization', authHeader)
      .set('x-request-id', addReq)
      .send({
        keywords: [{ text: 'char test laptop', matchType: 'EXACT' }],
        reason: 'test keyword',
      })
      .expect(201);
    expect(addRes.body.data).toHaveLength(1);
    const createdKwId = addRes.body.data[0].id as string;
    createdKeywordIds.push(createdKwId);

    const dbKw = await prisma.keyword.findUnique({ where: { id: createdKwId } });
    expect(dbKw?.text).toBe('char test laptop');

    const addAudit = await findAuditByRequestId(googleAdGroupId, addReq);
    expect(addAudit.action).toBe('keyword.add');
    expect(addAudit.entityType).toBe('AD_GROUP');
    expect(addAudit.outcome).toBe('SUCCESS');

    const metaRes = await request(app.getHttpServer())
      .post(`/api/v1/ad-groups/${metaAdGroupId}/keywords`)
      .set('Authorization', authHeader)
      .send({ keywords: [{ text: 'unsupported', matchType: 'EXACT' }] })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(metaRes.body).code).toBe('NOT_SUPPORTED');

    const pauseReq = reqId('kw-pause');
    const pauseRes = await request(app.getHttpServer())
      .patch(`/api/v1/keywords/${createdKwId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', pauseReq)
      .send({ status: 'PAUSED', reason: 'pause kw' })
      .expect(200);
    expect(pauseRes.body).toEqual({ id: createdKwId, status: 'PAUSED' });

    const pauseAudit = await findAuditByRequestId(createdKwId, pauseReq);
    expect(pauseAudit.action).toBe('status.update');
    expect(pauseAudit.entityType).toBe('KEYWORD');
    expect(pauseAudit.outcome).toBe('SUCCESS');

    const actReq = reqId('kw-act');
    const actRes = await request(app.getHttpServer())
      .patch(`/api/v1/keywords/${createdKwId}/status`)
      .set('Authorization', authHeader)
      .set('x-request-id', actReq)
      .send({ status: 'ACTIVE', reason: 'activate kw' })
      .expect(200);
    expect(actRes.body).toEqual({ id: createdKwId, status: 'ACTIVE' });

    const actAudit = await findAuditByRequestId(createdKwId, actReq);
    expect(actAudit.action).toBe('status.update');
    expect(actAudit.entityType).toBe('KEYWORD');
    expect(actAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes negative keyword add and remove', async () => {
    const addReq = reqId('neg-add');
    const addRes = await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${googleCampaignId}/negative-keywords`)
      .set('Authorization', authHeader)
      .set('x-request-id', addReq)
      .send({
        keywords: [{ text: 'char-neg-free', matchType: 'PHRASE' }],
        source: 'manual',
      })
      .expect(201);
    expect(addRes.body.data).toHaveLength(1);
    const negId = addRes.body.data[0].id as string;

    const addAudit = await findAuditByRequestId(googleCampaignId, addReq);
    expect(addAudit.action).toBe('negative_keyword.add');
    expect(addAudit.entityType).toBe('CAMPAIGN');
    expect(addAudit.outcome).toBe('SUCCESS');

    const delReq = reqId('neg-del');
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/campaigns/${googleCampaignId}/negative-keywords/${negId}`)
      .set('Authorization', authHeader)
      .set('x-request-id', delReq)
      .expect(200);
    expect(delRes.body).toEqual({ deleted: true });

    const dbNeg = await prisma.negativeKeyword.findUnique({ where: { id: negId } });
    expect(dbNeg).toBeNull();

    const delAudit = await findAuditByRequestId(googleCampaignId, delReq);
    expect(delAudit.action).toBe('negative_keyword.remove');
    expect(delAudit.entityType).toBe('CAMPAIGN');
    expect(delAudit.outcome).toBe('SUCCESS');
  });

  it('characterizes creative registration', async () => {
    const reqHeader = reqId('creative-create');
    const res = await request(app.getHttpServer())
      .post('/api/v1/creatives')
      .set('Authorization', authHeader)
      .set('x-request-id', reqHeader)
      .send({
        accountId: metaAccountId,
        type: 'IMAGE',
        name: `Char Creative ${runPrefix}`,
        headline: 'Characterization Ad',
        callToAction: 'LEARN_MORE',
      })
      .expect(201);
    const creativeId = res.body.id as string;
    createdCreativeIds.push(creativeId);
    expect(res.body.name).toBe(`Char Creative ${runPrefix}`);

    const dbCreative = await prisma.creative.findUnique({ where: { id: creativeId } });
    expect(dbCreative).not.toBeNull();

    const audit = await findAuditByRequestId(creativeId, reqHeader);
    expect(audit.action).toBe('creative.create');
    expect(audit.entityType).toBe('CREATIVE');
    expect(audit.outcome).toBe('SUCCESS');
  });

  it('documents that Meta campaign negative keyword requests return 422 NOT_SUPPORTED', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${metaCampaignId}/negative-keywords`)
      .set('Authorization', authHeader)
      .send({ keywords: [{ text: 'free', matchType: 'PHRASE' }] })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(res.body).code).toBe('NOT_SUPPORTED');
  });

  it('records a FAILED audit entry when an adapter write throws', async () => {
    const reqHeader = reqId('cmp-bidding-failed');
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/campaigns/${googleCampaignId}/bidding`)
      .set('Authorization', authHeader)
      .set('x-request-id', reqHeader)
      .send({ strategy: 'COST_CAP', currency: googleCurrency })
      .expect(422);
    expect(ApiErrorResponseSchema.parse(res.body).code).toBe('NOT_SUPPORTED');

    const audit = await findAuditByRequestId(googleCampaignId, reqHeader);
    expect(audit.action).toBe('bidding.update');
    expect(audit.entityType).toBe('CAMPAIGN');
    expect(audit.outcome).toBe('FAILED');
    expect(audit.reason).toContain('Meta-only');
  });
});
