import {
  AddKeywordsRequest,
  AddNegativeKeywordsRequest,
  DbMode,
  UpdateEntityStatusRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { supportsCapability } from '../../adapters/platform-capabilities';
import { NotFoundError, NotSupportedError } from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { CampaignsRepository } from './campaigns.repository';

@Injectable()
export class KeywordsService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async listKeywords(adGroupId: string) {
    const ag = await this.repo.findAdGroupById(adGroupId);
    if (!ag) throw new NotFoundError(`AdGroup ${adGroupId} was not found.`);
    if (!supportsCapability(ag.platform, 'KEYWORDS')) {
      throw new NotSupportedError(`Keywords are not supported on platform ${ag.platform}.`);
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
    if (!supportsCapability(ag.platform, 'KEYWORDS')) {
      throw new NotSupportedError(`Keywords are not supported on platform ${ag.platform}.`);
    }

    const mode = ag.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'keyword.add',
      entity: {
        entityType: 'AD_GROUP',
        entityId: adGroupId,
        platform: 'GOOGLE',
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(ag.campaign.account.connection);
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

        return { data: saved };
      },
      after: () => ({ keywords: body.keywords }),
    });
  }

  async updateKeywordStatus(id: string, body: UpdateEntityStatusRequest, ctx: RequestContext) {
    const kw = await this.repo.findKeywordById(id);
    if (!kw) throw new NotFoundError(`Keyword ${id} was not found.`);

    const mode = kw.adGroup.campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'status.update',
      entity: {
        entityType: 'KEYWORD',
        entityId: kw.id,
        platform: 'GOOGLE',
        mode,
      },
      ctx,
      reason: body.reason ?? null,
      before: { status: kw.status },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(
          kw.adGroup.campaign.account.connection,
        );
        await adapter.setStatus(
          {
            platform: 'GOOGLE',
            accountExternalId: kw.adGroup.campaign.account.externalId,
            entityType: 'KEYWORD',
            externalId: kw.externalId,
            parentExternalId: kw.adGroup.externalId,
          },
          body.status,
        );

        const updated = await this.repo.updateKeywordStatus(kw.id, body.status);
        return { id: updated.id, status: updated.status };
      },
      after: (updated) => ({ status: updated.status }),
    });
  }

  async listNegativeKeywords(campaignId: string) {
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    if (!supportsCapability(campaign.platform, 'NEGATIVE_KEYWORDS')) {
      throw new NotSupportedError(
        `Negative keywords are not supported on platform ${campaign.platform}.`,
      );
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
    if (!supportsCapability(campaign.platform, 'NEGATIVE_KEYWORDS')) {
      throw new NotSupportedError(
        `Negative keywords are not supported on platform ${campaign.platform}.`,
      );
    }

    const mode = campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'negative_keyword.add',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaignId,
        platform: 'GOOGLE',
        mode,
      },
      ctx,
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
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

        return {
          data: saved.map((n) => ({
            id: n.id,
            text: n.text,
            matchType: n.matchType,
            source: n.source,
          })),
        };
      },
      after: () => ({ source: body.source, keywords: body.keywords }),
    });
  }

  async removeNegativeKeyword(campaignId: string, negId: string, ctx: RequestContext) {
    const campaign = await this.repo.findCampaignById(campaignId);
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} was not found.`);
    if (!supportsCapability(campaign.platform, 'NEGATIVE_KEYWORDS')) {
      throw new NotSupportedError(
        `Negative keywords are not supported on platform ${campaign.platform}.`,
      );
    }

    const existing = await this.repo.findNegativeKeywordById(negId);
    if (!existing || existing.campaignId !== campaignId) {
      throw new NotFoundError(`Negative keyword ${negId} not found on campaign ${campaignId}.`);
    }

    const mode = campaign.account.connection.mode as DbMode;
    return this.writeExecutor.run({
      action: 'negative_keyword.remove',
      entity: {
        entityType: 'CAMPAIGN',
        entityId: campaignId,
        platform: 'GOOGLE',
        mode,
      },
      ctx,
      before: { id: existing.id, text: existing.text, matchType: existing.matchType },
      execute: async () => {
        const adapter = this.adapterResolver.forConnection(campaign.account.connection);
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
        return { deleted: true };
      },
    });
  }
}
