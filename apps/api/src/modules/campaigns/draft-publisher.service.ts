import {
  createMoney,
  DbMode,
  EntityStatus,
  parseMicros,
  PublishDraftRequest,
  PublishDraftResponse,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { supportsCapability } from '../../adapters/platform-capabilities';
import {
  AdPilotError,
  InvalidStateError,
  NotFoundError,
  NotSupportedError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { PublishedCampaignTree } from '../../domain';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository, DraftWithAccount } from './campaigns.repository';
import { evaluateDraftBudgetGuardrail } from './draft-budget-guardrail';
import { resolveNestedCreativesInPayload } from './draft-creative-resolver';

interface PublishExecutionResult {
  readonly response: PublishDraftResponse;
  readonly entityType: string;
  readonly entityId: string;
  readonly after: Record<string, unknown>;
}

const CAMPAIGN_PLATFORM_CONFIG_KEYS = [
  'merchantId',
  'salesCountry',
  'advantagePlusShopping',
  'existingCustomerBudgetPct',
  'catalogId',
] as const;

@Injectable()
export class DraftPublisherService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly guardrailsService: GuardrailsService,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async publishDraft(
    id: string,
    body: PublishDraftRequest,
    ctx: RequestContext,
  ): Promise<PublishDraftResponse> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    const idempotent = await this.tryIdempotentReturn(draft);
    if (idempotent) {
      return idempotent;
    }

    await this.assertPublishable(draft);

    let claimedVersion: number | undefined;
    let partialCampaignExternalId: string | undefined;

    const mode = draft.account.connection.mode as DbMode;
    const payload = (draft.payload as Record<string, unknown>) ?? {};

    const result = await this.writeExecutor.run<PublishExecutionResult>({
      action: 'draft.publish',
      entity: {
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode,
        draftId: draft.id,
      },
      ctx,
      before: { draftStatus: draft.status },
      guard: async () => {
        let currentBudgetMicros: bigint | null = null;
        if (draft.kind === 'BUDGET_CHANGE' && typeof payload['campaignId'] === 'string') {
          const targetCampaign = await this.repo.findCampaignById(payload['campaignId']);
          if (targetCampaign && targetCampaign.accountId === draft.accountId) {
            currentBudgetMicros =
              payload['lifetimeBudgetMicros'] !== undefined
                ? targetCampaign.lifetimeBudgetMicros
                : targetCampaign.dailyBudgetMicros;
          }
        }

        const evalRes = await evaluateDraftBudgetGuardrail(
          this.guardrailsService,
          draft,
          payload,
          currentBudgetMicros,
        );
        if (!evalRes.passed) {
          return {
            passed: false,
            reason: evalRes.blockingReason ?? 'Blocked by guardrail policy.',
            details: evalRes.blockingDetails,
            blockedBefore: { status: draft.status },
          };
        }

        if (draft.kind === 'STATUS_CHANGE' && payload['status'] === 'ACTIVE') {
          const actRes = await this.guardrailsService.evaluateActivation({
            accountId: draft.accountId,
            platform: draft.platform,
            confirm: payload['confirm'] === true || draft.status === 'APPROVED',
          });
          if (!actRes.passed) {
            return {
              passed: false,
              reason: actRes.reason ?? 'Activation confirmation required.',
              details: actRes.details,
              blockedBefore: { status: draft.status },
            };
          }
        }

        return { passed: true };
      },
      onFailure: async (err) => {
        if (claimedVersion === undefined) return;
        const msg = err instanceof Error ? err.message : String(err);
        const campaignExternalId = err instanceof AdPilotError
          ? err.details?.['campaignExternalId']
          : undefined;
        if (
          draft.platform === 'META' && draft.kind === 'CAMPAIGN' &&
          typeof campaignExternalId === 'string' && /^\d+$/.test(campaignExternalId)
        ) {
          partialCampaignExternalId = campaignExternalId;
        }
        await this.repo.updateDraftWithVersion(draft.id, claimedVersion, {
          status: 'FAILED',
          externalRef: partialCampaignExternalId,
          errorMessage: partialCampaignExternalId
            ? msg
            : `Check the provider for partially created or updated resources before creating a replacement. ${msg}`,
        });
      },
      failedAfter: () => partialCampaignExternalId
        ? {
            draftStatus: 'FAILED',
            externalRef: partialCampaignExternalId,
            platformStatusAtCreation: 'PAUSED',
          }
        : undefined,
      execute: async () => {
        const claimed = await this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'PUBLISHING',
        });
        claimedVersion = claimed.version;
        if (draft.kind === 'CAMPAIGN') {
          return this.publishCampaignDraft(draft, payload, claimed.version);
        }
        if (draft.kind === 'AD_GROUP') {
          return this.publishAdGroupDraft(draft, payload, claimed.version);
        }
        if (draft.kind === 'AD') {
          return this.publishAdDraft(draft, payload, claimed.version);
        }
        if (draft.kind === 'BUDGET_CHANGE') {
          return this.publishBudgetChangeDraft(draft, payload, claimed.version);
        }
        if (draft.kind === 'STATUS_CHANGE') {
          return this.publishStatusChangeDraft(draft, payload, claimed.version);
        }
        throw new ValidationError(`Unsupported draft kind for publish: ${draft.kind}`);
      },
      resolveSuccessEntity: (r) => ({
        entityType: r.entityType,
        entityId: r.entityId,
        draftId: draft.id,
      }),
      after: (r) => r.after,
    });

    return result.response;
  }

  private async tryIdempotentReturn(
    draft: DraftWithAccount,
  ): Promise<PublishDraftResponse | null> {
    if ((draft.status !== 'PUBLISHED' && draft.status !== 'ACTIVATED') || !draft.externalRef) {
      return null;
    }

    const existingCampaign = await this.repo.findCampaignByExternalId(
      draft.accountId,
      draft.externalRef,
    );
    const payload = (draft.payload as Record<string, unknown>) ?? {};
    const payloadCampaignId =
      typeof payload['campaignId'] === 'string' ? payload['campaignId'] : null;
    const fallbackCampaign =
      !existingCampaign && payloadCampaignId
        ? await this.repo.findCampaignById(payloadCampaignId)
        : null;
    const targetCampaign = existingCampaign ?? fallbackCampaign;

    return {
      status: 'PUBLISHED',
      version: draft.version,
      externalRef: draft.externalRef,
      campaignId: targetCampaign?.id ?? null,
      entityId: targetCampaign?.id ?? draft.id,
      platformStatus: targetCampaign?.status ?? 'PAUSED',
    };
  }

  private async assertPublishable(draft: DraftWithAccount): Promise<void> {
    const policy = await this.guardrailsService.resolvePolicy(draft.accountId, draft.platform);
    if (draft.status === 'PUBLISHING') {
      throw new InvalidStateError('Publishing is already in progress. If interrupted, reconcile this draft with the provider before replacing it.');
    }
    const allowedToPublish =
      policy.enabled && policy.requireApproval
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
  }

  private async publishCampaignDraft(
    draft: DraftWithAccount,
    payload: Record<string, unknown>,
    version: number,
  ): Promise<PublishExecutionResult> {
    const adapter = this.adapterResolver.forConnection(draft.account.connection);
    const resolvedPayload = await resolveNestedCreativesInPayload(this.repo, payload);
    const payloadWithCurrency: Record<string, unknown> = {
      ...resolvedPayload,
      currency: draft.account.currency,
    };
    const tree = await adapter.publishCampaignTree({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload: payloadWithCurrency,
    });

    const budgetRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const budgetMicros =
      typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
        ? parseMicros(budgetRaw)
        : null;
    const lifetimeMicros =
      typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint'
        ? parseMicros(lifetimeRaw)
        : null;

    const platformConfig: Record<string, unknown> = {};
    for (const k of CAMPAIGN_PLATFORM_CONFIG_KEYS) {
      if (payload[k] !== undefined) platformConfig[k] = payload[k];
    }

    const biddingObj =
      typeof payload['bidding'] === 'object' && payload['bidding'] !== null
        ? (payload['bidding'] as Record<string, unknown>)
        : null;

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
        biddingObj && typeof biddingObj['strategy'] === 'string'
          ? String(biddingObj['strategy'])
          : null,
      startDate:
        typeof payload['startDate'] === 'string' ? new Date(payload['startDate']) : new Date(),
      endDate: typeof payload['endDate'] === 'string' ? new Date(payload['endDate']) : null,
      raw: payload as Prisma.InputJsonValue,
    });

    const createdChildren = await this.persistPublishedCampaignTree(draft, campaign.id, tree);

    const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
      status: 'PUBLISHED',
      externalRef: tree.campaignExternalId,
      publishedAt: new Date(),
      errorMessage: null,
    });

    return {
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      after: {
        draftStatus: 'PUBLISHED',
        campaignId: campaign.id,
        externalRef: tree.campaignExternalId,
        platformStatus: 'PAUSED',
        dailyBudgetMicros: campaign.dailyBudgetMicros,
        lifetimeBudgetMicros: campaign.lifetimeBudgetMicros,
        createdChildren,
      },
      response: {
        status: 'PUBLISHED',
        version: updatedDraft.version,
        externalRef: tree.campaignExternalId,
        campaignId: campaign.id,
        entityId: campaign.id,
        platformStatus: 'PAUSED',
        createdChildren,
      },
    };
  }

  private async persistPublishedCampaignTree(
    draft: DraftWithAccount,
    campaignId: string,
    tree: PublishedCampaignTree,
  ): Promise<NonNullable<PublishDraftResponse['createdChildren']>> {
    let createdCreativesCount = 0;
    let createdAdsCount = 0;
    let createdKeywordsCount = 0;

    for (const agNode of tree.adGroups) {
      const savedAg = await this.repo.createAdGroupRecord({
        campaignId,
        platform: draft.platform,
        externalId: agNode.externalId,
        name: agNode.name,
        dailyBudgetMicros: agNode.dailyBudgetMicros ?? null,
        lifetimeBudgetMicros: agNode.lifetimeBudgetMicros ?? null,
        bidAmountMicros: agNode.bidAmountMicros ?? null,
        targeting: (agNode.targeting ?? undefined) as Prisma.InputJsonValue | undefined,
        adSchedule: (agNode.adSchedule ?? undefined) as Prisma.InputJsonValue | undefined,
        platformConfig: (agNode.platformConfig ?? undefined) as Prisma.InputJsonValue | undefined,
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
      await this.repo.upsertNegativeKeywords(campaignId, tree.negativeKeywords);
    }

    return {
      adGroups: tree.adGroups.length,
      creatives: createdCreativesCount,
      ads: createdAdsCount,
      keywords: createdKeywordsCount,
      negativeKeywords: tree.negativeKeywords.length,
    };
  }

  private async publishAdGroupDraft(
    draft: DraftWithAccount,
    payload: Record<string, unknown>,
    version: number,
  ): Promise<PublishExecutionResult> {
    const campaignId = String(payload['campaignId'] ?? '');
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    }

    const adapter = this.adapterResolver.forConnection(draft.account.connection);
    const ref = await adapter.createAdGroup({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload: {
        currency: draft.account.currency,
        ...payload,
        campaignExternalId: campaign.externalId,
      },
    });

    const budgetRaw = payload['dailyBudgetMicros'];
    const lifetimeRaw = payload['lifetimeBudgetMicros'];
    const adGroup = await this.repo.createAdGroupRecord({
      campaignId: campaign.id,
      platform: draft.platform,
      externalId: ref.externalId,
      name: String(payload['name']),
      dailyBudgetMicros:
        typeof budgetRaw === 'string' || typeof budgetRaw === 'bigint'
          ? parseMicros(budgetRaw)
          : null,
      lifetimeBudgetMicros:
        typeof lifetimeRaw === 'string' || typeof lifetimeRaw === 'bigint'
          ? parseMicros(lifetimeRaw)
          : null,
      targeting: (payload['audience'] ?? null) as Prisma.InputJsonValue,
    });

    const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
      status: 'PUBLISHED',
      externalRef: ref.externalId,
      publishedAt: new Date(),
    });

    return {
      entityType: 'AD_GROUP',
      entityId: adGroup.id,
      after: {
        draftStatus: 'PUBLISHED',
        adGroupId: adGroup.id,
        externalRef: ref.externalId,
        platformStatus: 'PAUSED',
      },
      response: {
        status: 'PUBLISHED',
        version: updatedDraft.version,
        externalRef: ref.externalId,
        campaignId: campaign.id,
        entityId: adGroup.id,
        platformStatus: 'PAUSED',
      },
    };
  }

  private async publishAdDraft(
    draft: DraftWithAccount,
    payload: Record<string, unknown>,
    version: number,
  ): Promise<PublishExecutionResult> {
    const adGroupId = String(payload['adGroupId'] ?? '');
    const adGroup = await this.repo.findAdGroupById(adGroupId);
    if (!adGroup) {
      throw new NotFoundError(`AdGroup ${adGroupId} was not found.`);
    }

    const adapter = this.adapterResolver.forConnection(draft.account.connection);
    let enrichedPayload: Record<string, unknown> = {
      ...payload,
      adGroupExternalId: adGroup.externalId,
    };
    if (typeof payload['creativeId'] === 'string' && !payload['creativeExternalId']) {
      const creative = await this.repo.findCreativeById(payload['creativeId']);
      if (creative) {
        enrichedPayload = {
          ...enrichedPayload,
          ...(creative.externalId ? { creativeExternalId: creative.externalId } : {}),
          creative: {
            name: creative.name,
            type: creative.type,
            headline: creative.headline,
            body: creative.body,
            callToAction: creative.callToAction,
            landingUrl: creative.landingUrl,
            mediaUrl: creative.mediaUrl,
          },
        };
      }
    }
    const ref = await adapter.createAd({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload: enrichedPayload,
    });

    const ad = await this.repo.createAdRecord({
      adGroupId: adGroup.id,
      creativeId: typeof payload['creativeId'] === 'string' ? payload['creativeId'] : null,
      platform: draft.platform,
      externalId: ref.externalId,
      name: String(payload['name']),
    });

    const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
      status: 'PUBLISHED',
      externalRef: ref.externalId,
      publishedAt: new Date(),
    });

    return {
      entityType: 'AD',
      entityId: ad.id,
      after: { draftStatus: 'PUBLISHED', adId: ad.id, externalRef: ref.externalId },
      response: {
        status: 'PUBLISHED',
        version: updatedDraft.version,
        externalRef: ref.externalId,
        campaignId: adGroup.campaignId,
        entityId: ad.id,
        platformStatus: 'PAUSED',
      },
    };
  }

  private async publishBudgetChangeDraft(
    draft: DraftWithAccount,
    payload: Record<string, unknown>,
    version: number,
  ): Promise<PublishExecutionResult> {
    const campaignId = String(payload['campaignId'] ?? '');
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign || campaign.accountId !== draft.accountId) {
      throw new NotFoundError(`Target campaign ${campaignId} was not found on this account.`);
    }

    const isLifetime = payload['lifetimeBudgetMicros'] !== undefined;
    const budgetKind: 'DAILY' | 'LIFETIME' = isLifetime ? 'LIFETIME' : 'DAILY';
    const rawMicros = isLifetime ? payload['lifetimeBudgetMicros'] : payload['dailyBudgetMicros'];
    if (typeof rawMicros !== 'string' && typeof rawMicros !== 'bigint') {
      throw new ValidationError('BUDGET_CHANGE draft requires dailyBudgetMicros or lifetimeBudgetMicros.');
    }

    const proposedMicros = parseMicros(rawMicros);
    const currency =
      typeof payload['currency'] === 'string' ? payload['currency'] : campaign.account.currency;

    const adapter = this.adapterResolver.forConnection(draft.account.connection);
    await adapter.updateBudget(
      {
        platform: draft.platform,
        accountExternalId: draft.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      createMoney(proposedMicros, currency),
      budgetKind,
    );

    const updatedCampaign = await this.repo.updateCampaignBudget(
      campaign.id,
      isLifetime
        ? { lifetimeBudgetMicros: proposedMicros }
        : { dailyBudgetMicros: proposedMicros },
    );

    const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
      status: 'PUBLISHED',
      externalRef: campaign.externalId,
      publishedAt: new Date(),
      errorMessage: null,
    });

    return {
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      after: {
        draftStatus: 'PUBLISHED',
        campaignId: campaign.id,
        externalRef: campaign.externalId,
        budgetKind,
        dailyBudgetMicros: updatedCampaign.dailyBudgetMicros,
        lifetimeBudgetMicros: updatedCampaign.lifetimeBudgetMicros,
      },
      response: {
        status: 'PUBLISHED',
        version: updatedDraft.version,
        externalRef: campaign.externalId,
        campaignId: campaign.id,
        entityId: campaign.id,
        platformStatus: updatedCampaign.status,
      },
    };
  }

  private async publishStatusChangeDraft(
    draft: DraftWithAccount,
    payload: Record<string, unknown>,
    version: number,
  ): Promise<PublishExecutionResult> {
    const adapter = this.adapterResolver.forConnection(draft.account.connection);

    // Case 1: Add negative keywords (e.g. from Search Term waste recommendations)
    if (payload['action'] === 'ADD_NEGATIVE_KEYWORDS') {
      const campaignId = String(payload['campaignId'] ?? '');
      const campaign = await this.repo.findCampaignById(campaignId);
      if (!campaign || campaign.accountId !== draft.accountId) {
        throw new NotFoundError(`Target campaign ${campaignId} was not found on this account.`);
      }
      if (!supportsCapability(draft.platform, 'NEGATIVE_KEYWORDS')) {
        throw new NotSupportedError(
          `Negative keywords are not supported on platform ${draft.platform}.`,
        );
      }

      const rawKeywords = Array.isArray(payload['keywords']) ? payload['keywords'] : [];
      const keywords = rawKeywords
        .filter((k): k is Record<string, unknown> => typeof k === 'object' && k !== null)
        .map((k) => {
          const matchType: 'EXACT' | 'PHRASE' | 'BROAD' =
            k['matchType'] === 'EXACT'
              ? 'EXACT'
              : k['matchType'] === 'BROAD'
                ? 'BROAD'
                : 'PHRASE';
          return {
            text: String(k['text'] ?? '').trim(),
            matchType,
          };
        })
        .filter((k) => k.text.length > 0);

      if (keywords.length === 0) {
        throw new ValidationError('ADD_NEGATIVE_KEYWORDS draft has no valid keywords.');
      }

      const source =
        typeof payload['source'] === 'string' && payload['source'] === 'search_term_report'
          ? 'search_term_report'
          : 'manual';

      const refs = await adapter.addNegativeKeywords(
        {
          platform: draft.platform,
          accountExternalId: draft.account.externalId,
          entityType: 'CAMPAIGN',
          externalId: campaign.externalId,
        },
        keywords.map((k) => ({ ...k, source })),
      );

      await this.repo.upsertNegativeKeywords(
        campaign.id,
        keywords.map((k, idx) => ({
          externalId: refs[idx]?.externalId ?? `neg-${Date.now()}-${idx}`,
          text: k.text,
          matchType: k.matchType,
          source,
        })),
      );

      const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
        status: 'PUBLISHED',
        externalRef: campaign.externalId,
        publishedAt: new Date(),
        errorMessage: null,
      });

      return {
        entityType: 'CAMPAIGN',
        entityId: campaign.id,
        after: {
          draftStatus: 'PUBLISHED',
          action: 'ADD_NEGATIVE_KEYWORDS',
          campaignId: campaign.id,
          keywords,
        },
        response: {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: campaign.externalId,
          campaignId: campaign.id,
          entityId: campaign.id,
          platformStatus: campaign.status,
        },
      };
    }

    const rawStatus = typeof payload['status'] === 'string' ? payload['status'].toUpperCase() : 'PAUSED';
    const targetStatus: EntityStatus =
      rawStatus === 'ACTIVE' || rawStatus === 'REMOVED' ? rawStatus : 'PAUSED';

    const keywordTarget = typeof payload['keywordId'] === 'string'
      ? { id: payload['keywordId'] }
      : typeof payload['keywordText'] === 'string'
        ? { text: payload['keywordText'] }
        : null;
    if (keywordTarget) {
      const campaignId = payload['campaignId'];
      if (typeof campaignId !== 'string') {
        throw new ValidationError('A keyword status change requires its campaign ID.');
      }
      const keyword = await this.repo.findKeywordInCampaign(campaignId, draft.accountId, keywordTarget);
      if (!keyword) {
        throw new NotFoundError('No unique keyword matched this campaign and account.');
      }

      await adapter.setStatus(
        {
          platform: draft.platform,
          accountExternalId: draft.account.externalId,
          entityType: 'KEYWORD',
          externalId: keyword.externalId,
          parentExternalId: keyword.adGroup.externalId,
        },
        targetStatus,
      );
      const updatedKeyword = await this.repo.updateKeywordStatus(keyword.id, targetStatus);
      const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
        status: 'PUBLISHED',
        externalRef: keyword.externalId,
        publishedAt: new Date(),
        errorMessage: null,
      });

      return {
        entityType: 'KEYWORD',
        entityId: keyword.id,
        after: { draftStatus: 'PUBLISHED', keywordId: keyword.id, status: updatedKeyword.status },
        response: {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: keyword.externalId,
          campaignId,
          entityId: keyword.id,
          platformStatus: updatedKeyword.status,
        },
      };
    }

    // Case 3: Ad status update (e.g. Creative Fatigue pause)
    if (typeof payload['adId'] === 'string') {
      const ad = await this.repo.findAdById(payload['adId']);
      if (!ad || ad.adGroup.campaign.accountId !== draft.accountId) {
        throw new NotFoundError(`Ad ${payload['adId']} was not found on this account.`);
      }
      await adapter.setStatus(
        {
          platform: draft.platform,
          accountExternalId: draft.account.externalId,
          entityType: 'AD',
          externalId: ad.externalId,
          parentExternalId: ad.adGroup.externalId,
        },
        targetStatus,
      );
      const updatedAd = await this.repo.updateAdStatus(ad.id, targetStatus);
      const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
        status: 'PUBLISHED',
        externalRef: ad.externalId,
        publishedAt: new Date(),
        errorMessage: null,
      });

      return {
        entityType: 'AD',
        entityId: ad.id,
        after: { draftStatus: 'PUBLISHED', adId: ad.id, status: updatedAd.status },
        response: {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: ad.externalId,
          campaignId: ad.adGroup.campaignId,
          entityId: ad.id,
          platformStatus: updatedAd.status,
        },
      };
    }

    // Case 4: AdGroup / AdSet status update
    if (typeof payload['adGroupId'] === 'string') {
      const ag = await this.repo.findAdGroupById(payload['adGroupId']);
      if (!ag || ag.campaign.accountId !== draft.accountId) {
        throw new NotFoundError(`AdGroup ${payload['adGroupId']} was not found on this account.`);
      }
      await adapter.setStatus(
        {
          platform: draft.platform,
          accountExternalId: draft.account.externalId,
          entityType: 'AD_GROUP',
          externalId: ag.externalId,
        },
        targetStatus,
      );
      const updatedAg = await this.repo.updateAdGroupStatus(ag.id, targetStatus);
      const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
        status: 'PUBLISHED',
        externalRef: ag.externalId,
        publishedAt: new Date(),
        errorMessage: null,
      });

      return {
        entityType: 'AD_GROUP',
        entityId: ag.id,
        after: { draftStatus: 'PUBLISHED', adGroupId: ag.id, status: updatedAg.status },
        response: {
          status: 'PUBLISHED',
          version: updatedDraft.version,
          externalRef: ag.externalId,
          campaignId: ag.campaignId,
          entityId: ag.id,
          platformStatus: updatedAg.status,
        },
      };
    }

    // Case 5: Campaign status update
    const campaignId = String(payload['campaignId'] ?? '');
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign || campaign.accountId !== draft.accountId) {
      throw new NotFoundError(`Target campaign ${campaignId} was not found on this account.`);
    }

    await adapter.setStatus(
      {
        platform: draft.platform,
        accountExternalId: draft.account.externalId,
        entityType: 'CAMPAIGN',
        externalId: campaign.externalId,
      },
      targetStatus,
    );
    const updatedCampaign = await this.repo.updateCampaignStatus(campaign.id, targetStatus);
    const updatedDraft = await this.repo.updateDraftWithVersion(draft.id, version, {
      status: 'PUBLISHED',
      externalRef: campaign.externalId,
      publishedAt: new Date(),
      errorMessage: null,
    });

    return {
      entityType: 'CAMPAIGN',
      entityId: campaign.id,
      after: { draftStatus: 'PUBLISHED', campaignId: campaign.id, status: updatedCampaign.status },
      response: {
        status: 'PUBLISHED',
        version: updatedDraft.version,
        externalRef: campaign.externalId,
        campaignId: campaign.id,
        entityId: campaign.id,
        platformStatus: updatedCampaign.status,
      },
    };
  }
}
