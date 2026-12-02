import {
  DbMode,
  parseMicros,
  PublishDraftRequest,
  PublishDraftResponse,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { PublishedCampaignTree } from '../../domain';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository, DraftWithAccount } from './campaigns.repository';
import { evaluateDraftBudgetGuardrail } from './draft-budget-guardrail';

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

    // Check optimistic lock version BEFORE mutating the external platform
    if (draft.version !== body.version) {
      await this.repo.updateDraftWithVersion(draft.id, body.version, {});
    }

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
        const evalRes = await evaluateDraftBudgetGuardrail(
          this.guardrailsService,
          draft,
          payload,
        );
        if (!evalRes.passed) {
          return {
            passed: false,
            reason: evalRes.blockingReason ?? 'Blocked by guardrail policy.',
            details: evalRes.blockingDetails,
            blockedBefore: { status: draft.status },
          };
        }
        return { passed: true };
      },
      onFailure: async (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        await this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'FAILED',
          errorMessage: msg,
        });
      },
      execute: async () => {
        if (draft.kind === 'CAMPAIGN') {
          return this.publishCampaignDraft(draft, payload, body.version);
        }
        if (draft.kind === 'AD_GROUP') {
          return this.publishAdGroupDraft(draft, payload, body.version);
        }
        if (draft.kind === 'AD') {
          return this.publishAdDraft(draft, payload, body.version);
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
    return {
      status: 'PUBLISHED',
      version: draft.version,
      externalRef: draft.externalRef,
      campaignId: existingCampaign?.id ?? null,
      entityId: existingCampaign?.id ?? draft.id,
      platformStatus: 'PAUSED',
    };
  }

  private async assertPublishable(draft: DraftWithAccount): Promise<void> {
    const policy = await this.guardrailsService.resolvePolicy(draft.accountId, draft.platform);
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
    const tree = await adapter.publishCampaignTree({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload,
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
      payload: { ...payload, campaignExternalId: campaign.externalId },
    });

    const budgetRaw = payload['dailyBudgetMicros'];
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
}
