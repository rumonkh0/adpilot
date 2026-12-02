import {
  ActivateCampaignRequest,
  AddKeywordsRequest,
  AddNegativeKeywordsRequest,
  ApproveDraftRequest,
  CreateCreativeRequest,
  CreateDraftRequest,
  createMoney,
  CreativesListQuery,
  DbMode,
  DraftDetail,
  DraftsListResponse,
  DraftsQuery,
  DraftSummary,
  DraftValidateResponse,
  parseMicros,
  PublishDraftRequest,
  PublishDraftResponse,
  RejectDraftRequest,
  UpdateAdGroupBudgetRequest,
  UpdateAdGroupTargetingRequest,
  UpdateCampaignBiddingRequest,
  UpdateCampaignBudgetRequest,
  UpdateDraftRequest,
  UpdateEntityStatusRequest,
  UpdateScheduleRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Draft, Prisma } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import {
  GuardrailBlockedError,
  InvalidStateError,
  NotFoundError,
  NotSupportedError,
  PlatformValidationError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import { ConnectionsService } from '../connections/connections.service';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository } from './campaigns.repository';

function mapDraftSummary(d: Draft): DraftSummary {
  return {
    id: d.id,
    accountId: d.accountId,
    platform: d.platform,
    kind: d.kind,
    status: d.status,
    version: d.version,
    externalRef: d.externalRef,
    createdBy: d.createdBy,
    createdByUserId: d.createdByUserId,
    approvedBy: d.approvedBy,
    approvedByUserId: d.approvedByUserId,
    publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

function mapDraftDetail(d: Draft): DraftDetail {
  return {
    ...mapDraftSummary(d),
    payload: (d.payload as Record<string, unknown>) ?? {},
    validationResult:
      typeof d.validationResult === 'object' && d.validationResult !== null
        ? (d.validationResult as Record<string, unknown>)
        : null,
    guardrailResult:
      typeof d.guardrailResult === 'object' && d.guardrailResult !== null
        ? (d.guardrailResult as Record<string, unknown>)
        : null,
    errorMessage: d.errorMessage,
  };
}

@Injectable()
export class CampaignsService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterFactory: AdapterFactory,
    private readonly connectionsService: ConnectionsService,
    private readonly guardrailsService: GuardrailsService,
    private readonly auditService: AuditService,
  ) {}

  private adapterFor(connection: import('@prisma/client').Connection) {
    const creds = this.connectionsService.resolveCredentials(connection);
    return this.adapterFactory.getAdapter(connection.platform, connection.mode, creds);
  }

  // ───────────────────────── DRAFTS LIFECYCLE ─────────────────────────

  async createDraft(body: CreateDraftRequest, ctx: RequestContext): Promise<DraftSummary> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const created = await this.repo.createDraft({
      accountId: account.id,
      platform: account.platform,
      kind: body.kind,
      payload: body.payload as Prisma.InputJsonValue,
      createdBy: ctx.actor,
      createdByUserId: ctx.actorUserId ?? null,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'draft.create',
      entityType: 'DRAFT',
      entityId: created.id,
      platform: account.platform,
      mode: account.connection.mode as DbMode,
      outcome: 'SUCCESS',
      after: { kind: created.kind, status: created.status, payload: body.payload },
      draftId: created.id,
    });

    return mapDraftSummary(created);
  }

  async listDrafts(query: DraftsQuery): Promise<DraftsListResponse> {
    const { items, nextCursor } = await this.repo.listDrafts(query);
    return {
      data: items.map(mapDraftSummary),
      nextCursor,
    };
  }

  async getDraft(id: string): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }
    return mapDraftDetail(draft);
  }

  async updateDraft(
    id: string,
    body: UpdateDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'DRAFT' && draft.status !== 'VALIDATED') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be edited. Allowed states: DRAFT, VALIDATED.`,
        { status: draft.status },
      );
    }

    const updated = await this.repo.updateDraftWithVersion(id, body.version, {
      status: 'DRAFT',
      payload: body.payload as Prisma.InputJsonValue,
      validationResult: Prisma.JsonNull,
      guardrailResult: Prisma.JsonNull,
      errorMessage: null,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'draft.update',
      entityType: 'DRAFT',
      entityId: draft.id,
      platform: draft.platform,
      mode: draft.account.connection.mode as DbMode,
      outcome: 'SUCCESS',
      before: { status: draft.status, version: draft.version, payload: draft.payload },
      after: { status: updated.status, version: updated.version, payload: body.payload },
      draftId: draft.id,
    });

    return mapDraftDetail(updated);
  }

  async validateDraft(id: string, ctx: RequestContext): Promise<DraftValidateResponse> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'DRAFT' && draft.status !== 'VALIDATED') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be validated.`,
        { status: draft.status },
      );
    }

    const mode = draft.account.connection.mode as DbMode;
    const adapter = this.adapterFor(draft.account.connection);
    const payload = (draft.payload as Record<string, unknown>) ?? {};

    // 1. Platform validate-only check (pure, no side effects)
    const validation = await adapter.validateDraft({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload,
    });

    // 2. Guardrail checks (daily or lifetime budget cap & currency match when budget is present)
    const budgetRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const proposedCurrency =
      typeof payload['currency'] === 'string' ? payload['currency'] : draft.account.currency;

    let guardrailEval = {
      passed: true,
      checks: [] as DraftValidateResponse['guardrail']['checks'],
      blockingReason: undefined as string | undefined,
      blockingDetails: undefined as Record<string, unknown> | undefined,
    };

    if (typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint') {
      const budgetMicros = parseMicros(budgetRaw);
      const evalRes = await this.guardrailsService.evaluateBudget({
        accountId: draft.accountId,
        accountCurrency: draft.account.currency,
        platform: draft.platform,
        proposedBudgetMicros: budgetMicros,
        proposedCurrency,
        budgetKind: 'DAILY',
      });
      guardrailEval = {
        passed: evalRes.passed,
        checks: evalRes.checks,
        blockingReason: evalRes.blockingReason,
        blockingDetails: evalRes.blockingDetails,
      };
    } else if (typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint') {
      const lifetimeMicros = parseMicros(lifetimeRaw);
      const evalRes = await this.guardrailsService.evaluateBudget({
        accountId: draft.accountId,
        accountCurrency: draft.account.currency,
        platform: draft.platform,
        proposedBudgetMicros: lifetimeMicros,
        proposedCurrency,
        budgetKind: 'LIFETIME',
      });
      guardrailEval = {
        passed: evalRes.passed,
        checks: evalRes.checks,
        blockingReason: evalRes.blockingReason,
        blockingDetails: evalRes.blockingDetails,
      };
    }

    if (!validation.valid) {
      await this.repo.updateDraftWithVersion(draft.id, draft.version, {
        status: 'DRAFT',
        validationResult: validation as unknown as Prisma.InputJsonValue,
        guardrailResult: {
          passed: guardrailEval.passed,
          checks: guardrailEval.checks,
        } as unknown as Prisma.InputJsonValue,
      });

      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'draft.validate',
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode,
        outcome: 'FAILED',
        reason: validation.errors.map((e) => e.message).join('; '),
        after: validation,
        draftId: draft.id,
      });

      throw new PlatformValidationError('Draft failed platform validation.', {
        errors: validation.errors,
        warnings: validation.warnings,
      });
    }

    if (!guardrailEval.passed) {
      await this.repo.updateDraftWithVersion(draft.id, draft.version, {
        status: 'DRAFT',
        validationResult: validation as unknown as Prisma.InputJsonValue,
        guardrailResult: {
          passed: false,
          checks: guardrailEval.checks,
        } as unknown as Prisma.InputJsonValue,
      });

      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'draft.validate',
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode,
        outcome: 'BLOCKED',
        reason: guardrailEval.blockingReason ?? 'Blocked by guardrail policy.',
        before: { status: draft.status },
        after: { guardrail: guardrailEval.checks },
        draftId: draft.id,
      });

      throw new GuardrailBlockedError(
        guardrailEval.blockingReason ?? 'Blocked by guardrail policy.',
        guardrailEval.blockingDetails,
      );
    }

    const updated = await this.repo.updateDraftWithVersion(draft.id, draft.version, {
      status: 'VALIDATED',
      validationResult: validation as unknown as Prisma.InputJsonValue,
      guardrailResult: {
        passed: true,
        checks: guardrailEval.checks,
      } as unknown as Prisma.InputJsonValue,
      errorMessage: null,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'draft.validate',
      entityType: 'DRAFT',
      entityId: draft.id,
      platform: draft.platform,
      mode,
      outcome: 'SUCCESS',
      before: { status: draft.status },
      after: { status: updated.status, version: updated.version },
      draftId: draft.id,
    });

    return {
      status: updated.status,
      version: updated.version,
      valid: true,
      errors: [],
      warnings: validation.warnings,
      guardrail: {
        passed: true,
        checks: guardrailEval.checks,
      },
    };
  }

  async approveDraft(
    id: string,
    body: ApproveDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'VALIDATED' && draft.status !== 'PENDING_APPROVAL') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be approved. Validate the draft first.`,
        { status: draft.status },
      );
    }

    const updated = await this.repo.updateDraftWithVersion(draft.id, body.version, {
      status: 'APPROVED',
      approvedBy: ctx.actor,
      approvedByUserId: ctx.actorUserId ?? null,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'draft.approve',
      entityType: 'DRAFT',
      entityId: draft.id,
      platform: draft.platform,
      mode: draft.account.connection.mode as DbMode,
      outcome: 'SUCCESS',
      reason: body.note ?? null,
      before: { status: draft.status },
      after: { status: updated.status, approvedBy: ctx.actor },
      draftId: draft.id,
    });

    return mapDraftDetail(updated);
  }

  async rejectDraft(
    id: string,
    body: RejectDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (
      draft.status !== 'DRAFT' &&
      draft.status !== 'VALIDATED' &&
      draft.status !== 'PENDING_APPROVAL'
    ) {
      throw new InvalidStateError(`Draft in status ${draft.status} cannot be rejected.`, {
        status: draft.status,
      });
    }

    const updated = await this.repo.updateDraftWithVersion(draft.id, body.version, {
      status: 'REJECTED',
      errorMessage: body.reason,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'draft.reject',
      entityType: 'DRAFT',
      entityId: draft.id,
      platform: draft.platform,
      mode: draft.account.connection.mode as DbMode,
      outcome: 'SUCCESS',
      reason: body.reason,
      before: { status: draft.status },
      after: { status: updated.status },
      draftId: draft.id,
    });

    return mapDraftDetail(updated);
  }

  async publishDraft(
    id: string,
    body: PublishDraftRequest,
    ctx: RequestContext,
  ): Promise<PublishDraftResponse> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    // Idempotent publish: if already published, return existing externalRef + campaignId
    if ((draft.status === 'PUBLISHED' || draft.status === 'ACTIVATED') && draft.externalRef) {
      const existingCampaign = await this.repo.findCampaignByExternalId(
        draft.accountId,
        draft.externalRef,
      );
      return {
        status: 'PUBLISHED',
        version: draft.version,
        externalRef: draft.externalRef,
        campaignId: existingCampaign?.id ?? null,
        entityId: existingCampaign?.id ?? draft.id,
        platformStatus: 'PAUSED',
      };
    }

    const policy = await this.guardrailsService.resolvePolicy(draft.accountId, draft.platform);
    const allowedToPublish = policy.enabled && policy.requireApproval
      ? draft.status === 'APPROVED'
      : draft.status === 'APPROVED' || draft.status === 'VALIDATED';

    if (!allowedToPublish) {
      throw new InvalidStateError(
        policy.enabled && policy.requireApproval
          ? `Draft must be APPROVED before publishing (current status: ${draft.status}).`
          : `Draft must be VALIDATED or APPROVED before publishing (current status: ${draft.status}).`,
        { status: draft.status, requireApproval: policy.requireApproval },
      );
    }

    const mode = draft.account.connection.mode as DbMode;
    const payload = (draft.payload as Record<string, unknown>) ?? {};

    // Re-evaluate budget guardrails at publish time (defense in depth)
    const budgetRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    if (typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint') {
      const proposedCurrency =
        typeof payload['currency'] === 'string' ? payload['currency'] : draft.account.currency;
      const evalRes = await this.guardrailsService.evaluateBudget({
        accountId: draft.accountId,
        accountCurrency: draft.account.currency,
        platform: draft.platform,
        proposedBudgetMicros: parseMicros(budgetRaw),
        proposedCurrency,
        budgetKind: 'DAILY',
      });

      if (!evalRes.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'draft.publish',
          entityType: 'DRAFT',
          entityId: draft.id,
          platform: draft.platform,
          mode,
          outcome: 'BLOCKED',
          reason: evalRes.blockingReason ?? 'Blocked by guardrail policy.',
          before: { status: draft.status },
          draftId: draft.id,
        });
        throw new GuardrailBlockedError(
          evalRes.blockingReason ?? 'Blocked by guardrail policy.',
          evalRes.blockingDetails,
        );
      }
    } else if (typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint') {
      const proposedCurrency =
        typeof payload['currency'] === 'string' ? payload['currency'] : draft.account.currency;
      const evalRes = await this.guardrailsService.evaluateBudget({
        accountId: draft.accountId,
        accountCurrency: draft.account.currency,
        platform: draft.platform,
        proposedBudgetMicros: parseMicros(lifetimeRaw),
        proposedCurrency,
        budgetKind: 'LIFETIME',
      });

      if (!evalRes.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'draft.publish',
          entityType: 'DRAFT',
          entityId: draft.id,
          platform: draft.platform,
          mode,
          outcome: 'BLOCKED',
          reason: evalRes.blockingReason ?? 'Blocked by guardrail policy.',
          before: { status: draft.status },
          draftId: draft.id,
        });
        throw new GuardrailBlockedError(
          evalRes.blockingReason ?? 'Blocked by guardrail policy.',
          evalRes.blockingDetails,
        );
      }
    }

    // Check optimistic lock version BEFORE mutating the external platform
    if (draft.version !== body.version) {
      await this.repo.updateDraftWithVersion(draft.id, body.version, {});
    }

    const adapter = this.adapterFor(draft.account.connection);

    try {
      if (draft.kind === 'CAMPAIGN') {
        const tree = await adapter.publishCampaignTree({
          accountExternalId: draft.account.externalId,
          platform: draft.platform,
          kind: draft.kind,
          payload,
        });

        const budgetMicros =
          typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
            ? parseMicros(budgetRaw)
            : null;
        const lifetimeMicros =
          typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint'
            ? parseMicros(lifetimeRaw)
            : null;

        const platformConfig: Record<string, unknown> = {};
        for (const k of [
          'merchantId',
          'salesCountry',
          'advantagePlusShopping',
          'existingCustomerBudgetPct',
          'catalogId',
        ]) {
          if (payload[k] !== undefined) platformConfig[k] = payload[k];
        }

        const campaign = await this.repo.createCampaignRecord({
          accountId: draft.accountId,
          platform: draft.platform,
          externalId: tree.campaignExternalId,
          name: String(payload['name']),
          objective: typeof payload['objective'] === 'string' ? payload['objective'] : null,
          channelType:
            typeof payload['channelType'] === 'string'
              ? payload['channelType']
              : draft.platform === 'GOOGLE'
                ? 'SEARCH'
                : 'SOCIAL',
          dailyBudgetMicros: budgetMicros,
          lifetimeBudgetMicros: lifetimeMicros,
          adSchedule: Array.isArray(payload['adSchedule'])
            ? (payload['adSchedule'] as Prisma.InputJsonValue)
            : undefined,
          platformConfig:
            Object.keys(platformConfig).length > 0
              ? (platformConfig as Prisma.InputJsonValue)
              : undefined,
          biddingStrategy:
            typeof payload['bidding'] === 'object' &&
            payload['bidding'] !== null &&
            typeof (payload['bidding'] as Record<string, unknown>)['strategy'] === 'string'
              ? String((payload['bidding'] as Record<string, unknown>)['strategy'])
              : null,
          startDate:
            typeof payload['startDate'] === 'string' ? new Date(payload['startDate']) : new Date(),
          endDate: typeof payload['endDate'] === 'string' ? new Date(payload['endDate']) : null,
          raw: payload as Prisma.InputJsonValue,
        });

        // Persist nested AdGroups / AdSets / AssetGroups + Creatives + Ads + Keywords + Negatives
        let createdCreativesCount = 0;
        let createdAdsCount = 0;
        let createdKeywordsCount = 0;

        for (const agNode of tree.adGroups) {
          const savedAg = await this.repo.createAdGroupRecord({
            campaignId: campaign.id,
            platform: draft.platform,
            externalId: agNode.externalId,
            name: agNode.name,
            dailyBudgetMicros: agNode.dailyBudgetMicros ?? null,
            lifetimeBudgetMicros: agNode.lifetimeBudgetMicros ?? null,
            bidAmountMicros: agNode.bidAmountMicros ?? null,
            targeting: (agNode.targeting ?? undefined) as Prisma.InputJsonValue | undefined,
            adSchedule: (agNode.adSchedule ?? undefined) as Prisma.InputJsonValue | undefined,
            platformConfig: (agNode.platformConfig ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
          });

          for (const adNode of agNode.ads) {
            let creativeId: string | null = null;
            if (adNode.creative) {
              const savedCreative = await this.repo.createPublishedCreativeRecord({
                accountId: draft.accountId,
                platform: draft.platform,
                externalId: adNode.creative.externalId,
                type: adNode.creative.type,
                name: adNode.creative.name,
                headline: adNode.creative.headline ?? null,
                body: adNode.creative.body ?? null,
                callToAction: adNode.creative.callToAction ?? null,
                landingUrl: adNode.creative.landingUrl ?? null,
                mediaUrl: adNode.creative.mediaUrl ?? null,
                assets: adNode.creative.assets
                  ? (adNode.creative.assets as unknown as Prisma.InputJsonValue)
                  : undefined,
              });
              creativeId = savedCreative.id;
              createdCreativesCount += 1;
            }

            await this.repo.createAdRecord({
              adGroupId: savedAg.id,
              creativeId,
              platform: draft.platform,
              externalId: adNode.externalId,
              name: adNode.name,
            });
            createdAdsCount += 1;
          }

          if (agNode.keywords.length > 0) {
            await this.repo.createKeywords(savedAg.id, agNode.keywords);
            createdKeywordsCount += agNode.keywords.length;
          }
        }

        if (tree.negativeKeywords.length > 0) {
          await this.repo.upsertNegativeKeywords(campaign.id, tree.negativeKeywords);
        }

        const createdChildren = {
          adGroups: tree.adGroups.length,
          creatives: createdCreativesCount,
          ads: createdAdsCount,
          keywords: createdKeywordsCount,
          negativeKeywords: tree.negativeKeywords.length,
        };

        const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'PUBLISHED',
          externalRef: tree.campaignExternalId,
          publishedAt: new Date(),
          errorMessage: null,
        });

        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'draft.publish',
          entityType: 'CAMPAIGN',
          entityId: campaign.id,
          platform: draft.platform,
          mode,
          outcome: 'SUCCESS',
          before: { draftStatus: draft.status },
          after: {
            draftStatus: 'PUBLISHED',
            campaignId: campaign.id,
            externalRef: tree.campaignExternalId,
            platformStatus: 'PAUSED',
            dailyBudgetMicros: campaign.dailyBudgetMicros,
            lifetimeBudgetMicros: campaign.lifetimeBudgetMicros,
            createdChildren,
          },
          draftId: draft.id,
        });

        return {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: tree.campaignExternalId,
          campaignId: campaign.id,
          entityId: campaign.id,
          platformStatus: 'PAUSED',
          createdChildren,
        };
      }

      if (draft.kind === 'AD_GROUP') {
        const campaignId = String(payload['campaignId'] ?? '');
        const campaign = await this.repo.findCampaignById(campaignId);
        if (!campaign) {
          throw new NotFoundError(`Campaign ${campaignId} was not found.`);
        }

        const ref = await adapter.createAdGroup({
          accountExternalId: draft.account.externalId,
          platform: draft.platform,
          kind: draft.kind,
          payload: { ...payload, campaignExternalId: campaign.externalId },
        });

        const adGroup = await this.repo.createAdGroupRecord({
          campaignId: campaign.id,
          platform: draft.platform,
          externalId: ref.externalId,
          name: String(payload['name']),
          dailyBudgetMicros:
            typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
              ? parseMicros(budgetRaw)
              : null,
          targeting: (payload['audience'] ?? null) as Prisma.InputJsonValue,
        });

        const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'PUBLISHED',
          externalRef: ref.externalId,
          publishedAt: new Date(),
        });

        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'draft.publish',
          entityType: 'AD_GROUP',
          entityId: adGroup.id,
          platform: draft.platform,
          mode,
          outcome: 'SUCCESS',
          before: { draftStatus: draft.status },
          after: {
            draftStatus: 'PUBLISHED',
            adGroupId: adGroup.id,
            externalRef: ref.externalId,
            platformStatus: 'PAUSED',
          },
          draftId: draft.id,
        });

        return {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: ref.externalId,
          campaignId: campaign.id,
          entityId: adGroup.id,
          platformStatus: 'PAUSED',
        };
      }

      if (draft.kind === 'AD') {
        const adGroupId = String(payload['adGroupId'] ?? '');
        const adGroup = await this.repo.findAdGroupById(adGroupId);
        if (!adGroup) {
          throw new NotFoundError(`AdGroup ${adGroupId} was not found.`);
        }

        const ref = await adapter.createAd({
          accountExternalId: draft.account.externalId,
          platform: draft.platform,
          kind: draft.kind,
          payload: { ...payload, adGroupExternalId: adGroup.externalId },
        });

        const ad = await this.repo.createAdRecord({
          adGroupId: adGroup.id,
          creativeId: typeof payload['creativeId'] === 'string' ? payload['creativeId'] : null,
          platform: draft.platform,
          externalId: ref.externalId,
          name: String(payload['name']),
        });

        const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'PUBLISHED',
          externalRef: ref.externalId,
          publishedAt: new Date(),
        });

        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'draft.publish',
          entityType: 'AD',
          entityId: ad.id,
          platform: draft.platform,
          mode,
          outcome: 'SUCCESS',
          before: { draftStatus: draft.status },
          after: { draftStatus: 'PUBLISHED', adId: ad.id, externalRef: ref.externalId },
          draftId: draft.id,
        });

        return {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: ref.externalId,
          campaignId: adGroup.campaignId,
          entityId: ad.id,
          platformStatus: 'PAUSED',
        };
      }

      throw new ValidationError(`Unsupported draft kind for publish: ${draft.kind}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.repo.updateDraftWithVersion(draft.id, body.version, {
        status: 'FAILED',
        errorMessage: msg,
      });
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'draft.publish',
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode,
        outcome: 'FAILED',
        reason: msg,
        draftId: draft.id,
      });
      throw err;
    }
  }

  // ───────────────────────── CAMPAIGN OPERATIONS ─────────────────────────

  async getCampaign(id: string) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }
    return {
      id: campaign.id,
      accountId: campaign.accountId,
      platform: campaign.platform,
      externalId: campaign.externalId,
      name: campaign.name,
      objective: campaign.objective,
      channelType: campaign.channelType,
      status: campaign.status,
      currency: campaign.account.currency,
      dailyBudgetMicros: campaign.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: campaign.lifetimeBudgetMicros?.toString() ?? null,
      adSchedule: campaign.adSchedule,
      platformConfig: campaign.platformConfig,
      biddingStrategy: campaign.biddingStrategy,
      adGroups: campaign.adGroups.map((g) => ({
        id: g.id,
        externalId: g.externalId,
        name: g.name,
        status: g.status,
        dailyBudgetMicros: g.dailyBudgetMicros?.toString() ?? null,
        lifetimeBudgetMicros: g.lifetimeBudgetMicros?.toString() ?? null,
        adSchedule: g.adSchedule,
        learningStatus: g.learningStatus,
      })),
      negativeKeywords: campaign.negativeKeywords.map((n) => ({
        id: n.id,
        text: n.text,
        matchType: n.matchType,
        source: n.source,
      })),
    };
  }

  async activateCampaign(id: string, body: ActivateCampaignRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const activationCheck = await this.guardrailsService.evaluateActivation({
      accountId: campaign.accountId,
      platform: campaign.platform,
      confirm: body.confirm,
    });

    if (!activationCheck.passed) {
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'campaign.activate',
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
        outcome: 'BLOCKED',
        reason: activationCheck.reason ?? 'Activation confirmation required.',
        before: { status: campaign.status },
        after: { status: 'ACTIVE' },
      });
      throw new GuardrailBlockedError(
        activationCheck.reason ?? 'Activation confirmation required.',
        activationCheck.details,
      );
    }

    const adapter = this.adapterFor(campaign.account.connection);
    await adapter.setStatus(
      {
        platform: campaign.platform,
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      'ACTIVE',
    );

    const updated = await this.repo.updateCampaignStatus(campaign.id, 'ACTIVE');
    await this.repo.markPublishedDraftsActivated(campaign.accountId, campaign.externalId);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'campaign.activate',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      platform: campaign.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { status: campaign.status },
      after: { status: updated.status },
    });

    return { id: updated.id, status: updated.status };
  }

  async updateCampaignStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    if (body.status === 'ACTIVE') {
      const check = await this.guardrailsService.evaluateActivation({
        accountId: campaign.accountId,
        platform: campaign.platform,
        confirm: body.confirm,
      });
      if (!check.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'status.update',
          entityType: 'CAMPAIGN',
          entityId: campaign.id,
          platform: campaign.platform,
          mode,
          outcome: 'BLOCKED',
          reason: check.reason ?? 'Activation confirmation required.',
          before: { status: campaign.status },
          after: { status: body.status },
        });
        throw new GuardrailBlockedError(
          check.reason ?? 'Activation confirmation required.',
          check.details,
        );
      }
    }

    const adapter = this.adapterFor(campaign.account.connection);
    await adapter.setStatus(
      {
        platform: campaign.platform,
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      body.status,
    );

    const updated = await this.repo.updateCampaignStatus(campaign.id, body.status);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'status.update',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      platform: campaign.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { status: campaign.status },
      after: { status: updated.status },
    });

    return { id: updated.id, status: updated.status };
  }

  async updateCampaignBudget(id: string, body: UpdateCampaignBudgetRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const isLifetime = body.lifetimeBudgetMicros !== undefined;
    const budgetKind: 'DAILY' | 'LIFETIME' = isLifetime ? 'LIFETIME' : 'DAILY';
    const rawMicrosStr = isLifetime ? body.lifetimeBudgetMicros! : body.dailyBudgetMicros!;
    const proposedMicros = parseMicros(rawMicrosStr);
    const currentMicros = isLifetime
      ? campaign.lifetimeBudgetMicros
      : campaign.dailyBudgetMicros;

    const evalRes = await this.guardrailsService.evaluateBudget({
      accountId: campaign.accountId,
      accountCurrency: campaign.account.currency,
      platform: campaign.platform,
      currentBudgetMicros: currentMicros,
      proposedBudgetMicros: proposedMicros,
      proposedCurrency: body.currency,
      budgetKind,
    });

    if (!evalRes.passed) {
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'budget.update',
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
        outcome: 'BLOCKED',
        reason: evalRes.blockingReason ?? 'Budget change blocked by guardrail.',
        before: {
          dailyBudgetMicros: campaign.dailyBudgetMicros,
          lifetimeBudgetMicros: campaign.lifetimeBudgetMicros,
        },
        after: isLifetime
          ? { lifetimeBudgetMicros: proposedMicros }
          : { dailyBudgetMicros: proposedMicros },
      });

      throw new GuardrailBlockedError(
        evalRes.blockingReason ?? 'Budget change blocked by guardrail.',
        evalRes.blockingDetails,
      );
    }

    const adapter = this.adapterFor(campaign.account.connection);
    await adapter.updateBudget(
      {
        platform: campaign.platform,
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      createMoney(proposedMicros, body.currency),
      budgetKind,
    );

    const updated = await this.repo.updateCampaignBudget(
      campaign.id,
      isLifetime
        ? { lifetimeBudgetMicros: proposedMicros }
        : { dailyBudgetMicros: proposedMicros },
    );
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'budget.update',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      platform: campaign.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: isLifetime
        ? { lifetimeBudgetMicros: campaign.lifetimeBudgetMicros }
        : { dailyBudgetMicros: campaign.dailyBudgetMicros },
      after: isLifetime
        ? { lifetimeBudgetMicros: updated.lifetimeBudgetMicros }
        : { dailyBudgetMicros: updated.dailyBudgetMicros },
    });

    return {
      id: updated.id,
      dailyBudgetMicros: updated.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: updated.lifetimeBudgetMicros?.toString() ?? null,
      currency: campaign.account.currency,
    };
  }

  async updateCampaignSchedule(id: string, body: UpdateScheduleRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(campaign.account.connection);
    await adapter.updateSchedule(
      {
        platform: campaign.platform,
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      body.schedule,
    );

    const updated = await this.repo.updateCampaignSchedule(
      campaign.id,
      body.schedule as unknown as Prisma.InputJsonValue,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'schedule.update',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      platform: campaign.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { adSchedule: campaign.adSchedule },
      after: { adSchedule: updated.adSchedule },
    });

    return { id: updated.id, adSchedule: updated.adSchedule };
  }

  async updateCampaignBidding(id: string, body: UpdateCampaignBiddingRequest, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${id} was not found.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const existingCfg =
      typeof campaign.platformConfig === 'object' &&
      campaign.platformConfig !== null &&
      !Array.isArray(campaign.platformConfig)
        ? (campaign.platformConfig as Record<string, unknown>)
        : {};
    const existingBidding =
      typeof existingCfg['bidding'] === 'object' && existingCfg['bidding'] !== null
        ? (existingCfg['bidding'] as Record<string, unknown>)
        : {};
    const currentCpaMicros =
      typeof existingBidding['targetCpaMicros'] === 'string'
        ? parseMicros(existingBidding['targetCpaMicros'])
        : null;
    const proposedCpaMicros = body.targetCpaMicros ? parseMicros(body.targetCpaMicros) : undefined;

    const evalRes = await this.guardrailsService.evaluateBidChange({
      accountId: campaign.accountId,
      accountCurrency: campaign.account.currency,
      platform: campaign.platform,
      proposedCurrency: body.currency,
      currentBidMicros: currentCpaMicros,
      proposedBidMicros: proposedCpaMicros,
      targetRoas: body.targetRoas,
    });

    if (!evalRes.passed) {
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
        action: 'bidding.update',
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        platform: campaign.platform,
        mode,
        outcome: 'BLOCKED',
        reason: evalRes.blockingReason ?? 'Bidding change blocked by guardrail.',
        before: {
          biddingStrategy: campaign.biddingStrategy,
          bidding: existingBidding,
        },
        after: {
          biddingStrategy: body.strategy,
          targetCpaMicros: body.targetCpaMicros ?? null,
          targetRoas: body.targetRoas ?? null,
        },
      });

      throw new GuardrailBlockedError(
        evalRes.blockingReason ?? 'Bidding change blocked by guardrail.',
        evalRes.blockingDetails,
      );
    }

    const adapter = this.adapterFor(campaign.account.connection);
    await adapter.updateCampaignBidding(
      {
        platform: campaign.platform,
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      {
        strategy: body.strategy,
        targetCpaMicros: proposedCpaMicros,
        targetRoas: body.targetRoas,
      },
    );

    const nextPlatformConfig: Record<string, unknown> = {
      ...existingCfg,
      bidding: {
        strategy: body.strategy,
        ...(proposedCpaMicros !== undefined
          ? { targetCpaMicros: proposedCpaMicros.toString() }
          : {}),
        ...(body.targetRoas !== undefined ? { targetRoas: body.targetRoas } : {}),
      },
    };

    const updated = await this.repo.updateCampaignBidding(
      campaign.id,
      body.strategy,
      nextPlatformConfig as Prisma.InputJsonValue,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'bidding.update',
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      platform: campaign.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: {
        biddingStrategy: campaign.biddingStrategy,
        bidding: existingBidding,
      },
      after: {
        biddingStrategy: updated.biddingStrategy,
        bidding: nextPlatformConfig['bidding'],
      },
    });

    return {
      id: updated.id,
      biddingStrategy: updated.biddingStrategy,
      platformConfig: updated.platformConfig,
      currency: campaign.account.currency,
    };
  }

  // ───────────────────────── AD GROUP / AD SET OPERATIONS ─────────────────────────

  async getAdGroup(id: string) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);
    return {
      id: ag.id,
      campaignId: ag.campaignId,
      platform: ag.platform,
      externalId: ag.externalId,
      name: ag.name,
      status: ag.status,
      currency: ag.campaign.account.currency,
      dailyBudgetMicros: ag.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: ag.lifetimeBudgetMicros?.toString() ?? null,
      bidAmountMicros: ag.bidAmountMicros?.toString() ?? null,
      adSchedule: ag.adSchedule,
      platformConfig: ag.platformConfig,
      learningStatus: ag.learningStatus,
      targeting: ag.targeting,
      ads: ag.ads.map((a) => ({ id: a.id, name: a.name, status: a.status })),
      keywords: ag.keywords.map((k) => ({
        id: k.id,
        text: k.text,
        matchType: k.matchType,
        status: k.status,
        qualityScore: k.qualityScore,
      })),
    };
  }

  async updateAdGroupStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    if (body.status === 'ACTIVE') {
      const check = await this.guardrailsService.evaluateActivation({
        accountId: ag.campaign.accountId,
        platform: ag.platform,
        confirm: body.confirm,
      });
      if (!check.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'status.update',
          entityType: 'AD_GROUP',
          entityId: ag.id,
          platform: ag.platform,
          mode,
          outcome: 'BLOCKED',
          reason: check.reason ?? 'Activation confirmation required.',
          before: { status: ag.status },
          after: { status: body.status },
        });
        throw new GuardrailBlockedError(check.reason ?? 'Activation confirmation required.', check.details);
      }
    }

    const adapter = this.adapterFor(ag.campaign.account.connection);
    await adapter.setStatus(
      {
        platform: ag.platform,
        accountExternalId: ag.campaign.account.externalId,
        entityType: 'AD_GROUP',
        externalId: ag.externalId,
      },
      body.status,
    );

    const updated = await this.repo.updateAdGroupStatus(ag.id, body.status);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'status.update',
      entityType: 'AD_GROUP',
      entityId: ag.id,
      platform: ag.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { status: ag.status },
      after: { status: updated.status },
    });

    return { id: updated.id, status: updated.status };
  }

  async updateAdGroupBudget(id: string, body: UpdateAdGroupBudgetRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    const proposedDaily = body.dailyBudgetMicros ? parseMicros(body.dailyBudgetMicros) : undefined;
    const proposedLifetime = body.lifetimeBudgetMicros
      ? parseMicros(body.lifetimeBudgetMicros)
      : undefined;
    const proposedBid = body.bidAmountMicros ? parseMicros(body.bidAmountMicros) : undefined;

    const hasBudgetChange = proposedDaily !== undefined || proposedLifetime !== undefined;
    const budgetKind: 'DAILY' | 'LIFETIME' =
      proposedLifetime !== undefined ? 'LIFETIME' : 'DAILY';
    const proposedBudgetVal = proposedLifetime ?? proposedDaily;

    // 1. Evaluate ALL guardrails (budget + bid) before executing any platform mutation
    if (hasBudgetChange && proposedBudgetVal !== undefined) {
      const currentVal =
        budgetKind === 'LIFETIME' ? ag.lifetimeBudgetMicros : ag.dailyBudgetMicros;
      const evalRes = await this.guardrailsService.evaluateBudget({
        accountId: ag.campaign.accountId,
        accountCurrency: ag.campaign.account.currency,
        platform: ag.platform,
        currentBudgetMicros: currentVal,
        proposedBudgetMicros: proposedBudgetVal,
        proposedCurrency: body.currency,
        budgetKind,
      });

      if (!evalRes.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'budget.update',
          entityType: 'AD_GROUP',
          entityId: ag.id,
          platform: ag.platform,
          mode,
          outcome: 'BLOCKED',
          reason: evalRes.blockingReason ?? 'Ad group budget blocked by guardrail.',
          before: {
            dailyBudgetMicros: ag.dailyBudgetMicros,
            lifetimeBudgetMicros: ag.lifetimeBudgetMicros,
          },
          after: {
            dailyBudgetMicros: proposedDaily,
            lifetimeBudgetMicros: proposedLifetime,
          },
        });
        throw new GuardrailBlockedError(
          evalRes.blockingReason ?? 'Ad group budget blocked by guardrail.',
          evalRes.blockingDetails,
        );
      }
    }

    if (proposedBid !== undefined) {
      const bidEval = await this.guardrailsService.evaluateBidChange({
        accountId: ag.campaign.accountId,
        accountCurrency: ag.campaign.account.currency,
        platform: ag.platform,
        proposedCurrency: body.currency,
        currentBidMicros: ag.bidAmountMicros,
        proposedBidMicros: proposedBid,
      });

      if (!bidEval.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'budget.update',
          entityType: 'AD_GROUP',
          entityId: ag.id,
          platform: ag.platform,
          mode,
          outcome: 'BLOCKED',
          reason: bidEval.blockingReason ?? 'Ad group bid blocked by guardrail.',
          before: { bidAmountMicros: ag.bidAmountMicros },
          after: { bidAmountMicros: proposedBid },
        });
        throw new GuardrailBlockedError(
          bidEval.blockingReason ?? 'Ad group bid blocked by guardrail.',
          bidEval.blockingDetails,
        );
      }
    }

    // 2. Execute validated platform mutations
    const adapter = this.adapterFor(ag.campaign.account.connection);
    const agRef = {
      platform: ag.platform,
      accountExternalId: ag.campaign.account.externalId,
      entityType: 'AD_GROUP' as const,
      externalId: ag.externalId,
    };

    if (hasBudgetChange && proposedBudgetVal !== undefined) {
      await adapter.updateBudget(agRef, createMoney(proposedBudgetVal, body.currency), budgetKind);
    }

    if (proposedBid !== undefined) {
      await adapter.updateAdGroupBid(
        agRef,
        createMoney(proposedBid, body.currency),
        body.bidStrategy,
      );
    }

    const updated = await this.repo.updateAdGroupBudget(ag.id, {
      ...(proposedDaily !== undefined ? { dailyBudgetMicros: proposedDaily } : {}),
      ...(proposedLifetime !== undefined ? { lifetimeBudgetMicros: proposedLifetime } : {}),
      ...(proposedBid !== undefined ? { bidAmountMicros: proposedBid } : {}),
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'budget.update',
      entityType: 'AD_GROUP',
      entityId: ag.id,
      platform: ag.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: {
        dailyBudgetMicros: ag.dailyBudgetMicros,
        lifetimeBudgetMicros: ag.lifetimeBudgetMicros,
        bidAmountMicros: ag.bidAmountMicros,
      },
      after: {
        dailyBudgetMicros: updated.dailyBudgetMicros,
        lifetimeBudgetMicros: updated.lifetimeBudgetMicros,
        bidAmountMicros: updated.bidAmountMicros,
      },
    });

    return {
      id: updated.id,
      dailyBudgetMicros: updated.dailyBudgetMicros?.toString() ?? null,
      lifetimeBudgetMicros: updated.lifetimeBudgetMicros?.toString() ?? null,
      bidAmountMicros: updated.bidAmountMicros?.toString() ?? null,
      currency: ag.campaign.account.currency,
    };
  }

  async updateAdGroupSchedule(id: string, body: UpdateScheduleRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(ag.campaign.account.connection);
    await adapter.updateSchedule(
      {
        platform: ag.platform,
        accountExternalId: ag.campaign.account.externalId,
        entityType: 'AD_GROUP',
        externalId: ag.externalId,
      },
      body.schedule,
    );

    const updated = await this.repo.updateAdGroupSchedule(
      ag.id,
      body.schedule as unknown as Prisma.InputJsonValue,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'schedule.update',
      entityType: 'AD_GROUP',
      entityId: ag.id,
      platform: ag.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { adSchedule: ag.adSchedule },
      after: { adSchedule: updated.adSchedule },
    });

    return { id: updated.id, adSchedule: updated.adSchedule };
  }

  async updateAdGroupTargeting(
    id: string,
    body: UpdateAdGroupTargetingRequest,
    ctx: RequestContext,
  ) {
    const ag = await this.repo.findAdGroupById(id);
    if (!ag) throw new NotFoundError(`AdGroup ${id} was not found.`);

    const mode = ag.campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(ag.campaign.account.connection);

    await adapter.updateTargeting(
      {
        platform: ag.platform,
        accountExternalId: ag.campaign.account.externalId,
        entityType: 'AD_GROUP',
        externalId: ag.externalId,
      },
      body.targeting,
    );

    const updated = await this.repo.updateAdGroupTargeting(
      ag.id,
      body.targeting as Prisma.InputJsonValue,
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'targeting.update',
      entityType: 'AD_GROUP',
      entityId: ag.id,
      platform: ag.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { targeting: ag.targeting },
      after: { targeting: updated.targeting },
    });

    return { id: updated.id, targeting: updated.targeting };
  }

  // ───────────────────────── AD & CREATIVE OPERATIONS ─────────────────────────

  async getAd(id: string) {
    const ad = await this.repo.findAdById(id);
    if (!ad) throw new NotFoundError(`Ad ${id} was not found.`);
    return {
      id: ad.id,
      adGroupId: ad.adGroupId,
      creativeId: ad.creativeId,
      platform: ad.platform,
      externalId: ad.externalId,
      name: ad.name,
      status: ad.status,
      qualityRanking: ad.qualityRanking,
      engagementRanking: ad.engagementRanking,
      conversionRanking: ad.conversionRanking,
      disapprovalReason: ad.disapprovalReason,
      creative: ad.creative,
    };
  }

  async updateAdStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const ad = await this.repo.findAdById(id);
    if (!ad) throw new NotFoundError(`Ad ${id} was not found.`);

    const mode = ad.adGroup.campaign.account.connection.mode as DbMode;
    if (body.status === 'ACTIVE') {
      const check = await this.guardrailsService.evaluateActivation({
        accountId: ad.adGroup.campaign.accountId,
        platform: ad.platform,
        confirm: body.confirm,
      });
      if (!check.passed) {
        await this.auditService.record({
          requestId: ctx.requestId,
          actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
          action: 'status.update',
          entityType: 'AD',
          entityId: ad.id,
          platform: ad.platform,
          mode,
          outcome: 'BLOCKED',
          reason: check.reason ?? 'Activation confirmation required.',
          before: { status: ad.status },
          after: { status: body.status },
        });
        throw new GuardrailBlockedError(check.reason ?? 'Activation confirmation required.', check.details);
      }
    }

    const adapter = this.adapterFor(ad.adGroup.campaign.account.connection);
    await adapter.setStatus(
      {
        platform: ad.platform,
        accountExternalId: ad.adGroup.campaign.account.externalId,
        entityType: 'AD',
        externalId: ad.externalId,
      },
      body.status,
    );

    const updated = await this.repo.updateAdStatus(ad.id, body.status);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'status.update',
      entityType: 'AD',
      entityId: ad.id,
      platform: ad.platform,
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { status: ad.status },
      after: { status: updated.status },
    });

    return { id: updated.id, status: updated.status };
  }

  async listCreatives(query: CreativesListQuery) {
    const { items, nextCursor } = await this.repo.listCreatives(query);
    return { data: items, nextCursor };
  }

  async createCreative(body: CreateCreativeRequest, ctx: RequestContext) {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);

    const created = await this.repo.createCreative(account.platform, body);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'creative.create',
      entityType: 'CREATIVE',
      entityId: created.id,
      platform: account.platform,
      mode: account.connection.mode as DbMode,
      outcome: 'SUCCESS',
      after: { id: created.id, name: created.name, type: created.type },
    });
    return created;
  }

  // ───────────────────────── KEYWORDS & NEGATIVE KEYWORDS ─────────────────────────

  async listKeywords(adGroupId: string) {
    const ag = await this.repo.findAdGroupById(adGroupId);
    if (!ag) throw new NotFoundError(`AdGroup ${adGroupId} was not found.`);
    if (ag.platform !== 'GOOGLE') {
      throw new NotSupportedError('Keywords are not supported on platform META.');
    }
    const keywords = await this.repo.listKeywordsByAdGroup(adGroupId);
    return {
      data: keywords.map((k) => ({
        id: k.id,
        externalId: k.externalId,
        text: k.text,
        matchType: k.matchType,
        status: k.status,
        qualityScore: k.qualityScore,
        expectedCtr: k.expectedCtr,
        adRelevance: k.adRelevance,
        landingPageExperience: k.landingPageExperience,
        avgCpcMicros: k.avgCpcMicros?.toString() ?? null,
      })),
    };
  }

  async addKeywords(adGroupId: string, body: AddKeywordsRequest, ctx: RequestContext) {
    const ag = await this.repo.findAdGroupById(adGroupId);
    if (!ag) throw new NotFoundError(`AdGroup ${adGroupId} was not found.`);
    if (ag.platform !== 'GOOGLE') {
      throw new NotSupportedError('Keywords are not supported on platform META.');
    }

    const mode = ag.campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(ag.campaign.account.connection);
    const refs = await adapter.addKeywords(
      {
        platform: 'GOOGLE',
        accountExternalId: ag.campaign.account.externalId,
        entityType: 'AD_GROUP',
        externalId: ag.externalId,
      },
      body.keywords,
    );

    const saved = await this.repo.createKeywords(
      adGroupId,
      body.keywords.map((kw, idx) => ({
        externalId: refs[idx]?.externalId ?? `kw-${Date.now()}-${idx}`,
        text: kw.text,
        matchType: kw.matchType,
      })),
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'keyword.add',
      entityType: 'AD_GROUP',
      entityId: adGroupId,
      platform: 'GOOGLE',
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      after: { keywords: body.keywords },
    });

    return { data: saved };
  }

  async updateKeywordStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const kw = await this.repo.findKeywordById(id);
    if (!kw) throw new NotFoundError(`Keyword ${id} was not found.`);

    const mode = kw.adGroup.campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(kw.adGroup.campaign.account.connection);
    await adapter.setStatus(
      {
        platform: 'GOOGLE',
        accountExternalId: kw.adGroup.campaign.account.externalId,
        entityType: 'KEYWORD',
        externalId: kw.externalId,
      },
      body.status,
    );

    const updated = await this.repo.updateKeywordStatus(kw.id, body.status);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'status.update',
      entityType: 'KEYWORD',
      entityId: kw.id,
      platform: 'GOOGLE',
      mode,
      outcome: 'SUCCESS',
      reason: body.reason ?? null,
      before: { status: kw.status },
      after: { status: updated.status },
    });

    return { id: updated.id, status: updated.status };
  }

  async listNegativeKeywords(campaignId: string) {
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    if (campaign.platform !== 'GOOGLE') {
      throw new NotSupportedError('Negative keywords are not supported on platform META.');
    }
    const items = await this.repo.listNegativeKeywords(campaignId);
    return {
      data: items.map((n) => ({
        id: n.id,
        campaignId: n.campaignId,
        externalId: n.externalId,
        text: n.text,
        matchType: n.matchType,
        source: n.source,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async addNegativeKeywords(
    campaignId: string,
    body: AddNegativeKeywordsRequest,
    ctx: RequestContext,
  ) {
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    if (campaign.platform !== 'GOOGLE') {
      throw new NotSupportedError('Negative keywords are not supported on platform META.');
    }

    const mode = campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(campaign.account.connection);
    const refs = await adapter.addNegativeKeywords(
      {
        platform: 'GOOGLE',
        accountExternalId: campaign.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      body.keywords.map((k) => ({ ...k, source: body.source })),
    );

    const saved = await this.repo.upsertNegativeKeywords(
      campaignId,
      body.keywords.map((k, idx) => ({
        externalId: refs[idx]?.externalId ?? `neg-${Date.now()}-${idx}`,
        text: k.text,
        matchType: k.matchType,
        source: body.source,
      })),
    );

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'negative_keyword.add',
      entityType: 'CAMPAIGN',
      entityId: campaignId,
      platform: 'GOOGLE',
      mode,
      outcome: 'SUCCESS',
      after: { source: body.source, keywords: body.keywords },
    });

    return {
      data: saved.map((n) => ({
        id: n.id,
        text: n.text,
        matchType: n.matchType,
        source: n.source,
      })),
    };
  }

  async removeNegativeKeyword(campaignId: string, negId: string, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    if (campaign.platform !== 'GOOGLE') {
      throw new NotSupportedError('Negative keywords are not supported on platform META.');
    }

    const existing = await this.repo.findNegativeKeywordById(negId);
    if (!existing || existing.campaignId !== campaignId) {
      throw new NotFoundError(`Negative keyword ${negId} not found on campaign ${campaignId}.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    const adapter = this.adapterFor(campaign.account.connection);
    if (existing.externalId) {
      await adapter.removeNegativeKeyword(
        {
          platform: 'GOOGLE',
          accountExternalId: campaign.account.externalId,
          entityType: 'CAMPAIGN',
          externalId: campaign.externalId,
        },
        existing.externalId,
      );
    }

    await this.repo.deleteNegativeKeyword(negId);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'negative_keyword.remove',
      entityType: 'CAMPAIGN',
      entityId: campaignId,
      platform: 'GOOGLE',
      mode,
      outcome: 'SUCCESS',
      before: { id: existing.id, text: existing.text, matchType: existing.matchType },
    });

    return { deleted: true };
  }
}
