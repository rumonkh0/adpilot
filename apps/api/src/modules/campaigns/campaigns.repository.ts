import {
  CreateCreativeRequest,
  CreativesListQuery,
  DraftKind,
  DraftsQuery,
  DraftStatus,
  EntityStatus,
  Platform,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  Ad,
  AdAccount,
  AdGroup,
  Campaign,
  Connection,
  Creative,
  CreativeType,
  Draft,
  DraftKind as PrismaDraftKind,
  DraftStatus as PrismaDraftStatus,
  EntityStatus as PrismaEntityStatus,
  Keyword,
  NegativeKeyword,
  Prisma,
} from '@prisma/client';
import { VersionConflictError } from '../../common/errors/adpilot.error';
import { PrismaService } from '../../prisma/prisma.service';

export type AccountWithConnection = AdAccount & { connection: Connection };
export type DraftWithAccount = Draft & { account: AccountWithConnection };
export type CampaignWithAccount = Campaign & { account: AccountWithConnection };
export type AdGroupWithHierarchy = AdGroup & { campaign: CampaignWithAccount };
export type AdWithHierarchy = Ad & { creative: Creative | null; adGroup: AdGroupWithHierarchy };
export type KeywordWithHierarchy = Keyword & { adGroup: AdGroupWithHierarchy };

@Injectable()
export class CampaignsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAccountWithConnection(accountId: string): Promise<AccountWithConnection | null> {
    return this.prisma.adAccount.findUnique({
      where: { id: accountId },
      include: { connection: true },
    });
  }

  // ─── Drafts ───

  async createDraft(input: {
    accountId: string;
    platform: Platform;
    kind: DraftKind;
    payload: Prisma.InputJsonValue;
    createdBy: string;
    createdByUserId?: string | null;
  }): Promise<Draft> {
    return this.prisma.draft.create({
      data: {
        accountId: input.accountId,
        platform: input.platform,
        kind: input.kind as PrismaDraftKind,
        status: PrismaDraftStatus.DRAFT,
        payload: input.payload,
        createdBy: input.createdBy,
        createdByUserId: input.createdByUserId ?? null,
        version: 1,
      },
    });
  }

  async findDraftById(id: string): Promise<DraftWithAccount | null> {
    return this.prisma.draft.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  async listDrafts(query: DraftsQuery): Promise<{ items: Draft[]; nextCursor: string | null }> {
    const where: Prisma.DraftWhereInput = {
      ...(query.status ? { status: query.status as PrismaDraftStatus } : {}),
      ...(query.kind ? { kind: query.kind as PrismaDraftKind } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
    };

    const rows = await this.prisma.draft.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore && items.length > 0 ? (items[items.length - 1]?.id ?? null) : null;
    return { items, nextCursor };
  }

  /**
   * Optimistically locked draft update (UPDATE ... WHERE id = ? AND version = ?).
   */
  async updateDraftWithVersion(
    id: string,
    expectedVersion: number,
    data: {
      status?: DraftStatus;
      payload?: Prisma.InputJsonValue;
      validationResult?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
      guardrailResult?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
      externalRef?: string | null;
      errorMessage?: string | null;
      approvedBy?: string | null;
      approvedByUserId?: string | null;
      publishedAt?: Date | null;
    },
  ): Promise<Draft> {
    const res = await this.prisma.draft.updateMany({
      where: { id, version: expectedVersion },
      data: {
        ...(data.status ? { status: data.status as PrismaDraftStatus } : {}),
        ...(data.payload !== undefined ? { payload: data.payload } : {}),
        ...(data.validationResult !== undefined ? { validationResult: data.validationResult } : {}),
        ...(data.guardrailResult !== undefined ? { guardrailResult: data.guardrailResult } : {}),
        ...(data.externalRef !== undefined ? { externalRef: data.externalRef } : {}),
        ...(data.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
        ...(data.approvedBy !== undefined ? { approvedBy: data.approvedBy } : {}),
        ...(data.approvedByUserId !== undefined ? { approvedByUserId: data.approvedByUserId } : {}),
        ...(data.publishedAt !== undefined ? { publishedAt: data.publishedAt } : {}),
        version: { increment: 1 },
      },
    });

    if (res.count === 0) {
      throw new VersionConflictError(
        `Draft ${id} version ${expectedVersion} is stale; reload and retry.`,
        { draftId: id, expectedVersion },
      );
    }

    const updated = await this.prisma.draft.findUnique({ where: { id } });
    if (!updated) {
      throw new VersionConflictError(`Draft ${id} disappeared during update.`);
    }
    return updated;
  }

  async markPublishedDraftsActivated(accountId: string, externalRef: string): Promise<void> {
    await this.prisma.draft.updateMany({
      where: {
        accountId,
        externalRef,
        status: PrismaDraftStatus.PUBLISHED,
      },
      data: { status: PrismaDraftStatus.ACTIVATED },
    });
  }

  // ─── Campaigns ───

  async findCampaignById(id: string): Promise<
    (CampaignWithAccount & {
      adGroups: AdGroup[];
      negativeKeywords: NegativeKeyword[];
    }) | null
  > {
    return this.prisma.campaign.findUnique({
      where: { id },
      include: {
        account: { include: { connection: true } },
        adGroups: { orderBy: { name: 'asc' } },
        negativeKeywords: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async findCampaignByExternalId(accountId: string, externalId: string): Promise<Campaign | null> {
    return this.prisma.campaign.findUnique({
      where: { accountId_externalId: { accountId, externalId } },
    });
  }

  async createCampaignRecord(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    name: string;
    objective?: string | null;
    channelType?: string | null;
    dailyBudgetMicros?: bigint | null;
    lifetimeBudgetMicros?: bigint | null;
    adSchedule?: Prisma.InputJsonValue;
    platformConfig?: Prisma.InputJsonValue;
    biddingStrategy?: string | null;
    startDate?: Date;
    endDate?: Date | null;
    raw?: Prisma.InputJsonValue;
  }): Promise<Campaign> {
    return this.prisma.campaign.create({
      data: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        objective: input.objective ?? null,
        channelType: input.channelType ?? null,
        status: PrismaEntityStatus.PAUSED, // Always PAUSED
        dailyBudgetMicros: input.dailyBudgetMicros ?? null,
        lifetimeBudgetMicros: input.lifetimeBudgetMicros ?? null,
        adSchedule: input.adSchedule ?? Prisma.JsonNull,
        platformConfig: input.platformConfig ?? Prisma.JsonNull,
        biddingStrategy: input.biddingStrategy ?? null,
        startDate: input.startDate ?? new Date(),
        endDate: input.endDate ?? null,
        raw: input.raw ?? Prisma.JsonNull,
      },
    });
  }

  async updateCampaignStatus(id: string, status: EntityStatus): Promise<Campaign> {
    return this.prisma.campaign.update({
      where: { id },
      data: { status: status as PrismaEntityStatus },
    });
  }

  async updateCampaignBudget(
    id: string,
    data: { dailyBudgetMicros?: bigint; lifetimeBudgetMicros?: bigint },
  ): Promise<Campaign> {
    return this.prisma.campaign.update({
      where: { id },
      data,
    });
  }

  async updateCampaignSchedule(id: string, adSchedule: Prisma.InputJsonValue): Promise<Campaign> {
    return this.prisma.campaign.update({
      where: { id },
      data: { adSchedule },
    });
  }

  async updateCampaignBidding(
    id: string,
    biddingStrategy: string,
    platformConfig: Prisma.InputJsonValue,
  ): Promise<Campaign> {
    return this.prisma.campaign.update({
      where: { id },
      data: { biddingStrategy, platformConfig },
    });
  }

  // ─── Ad Groups / Ad Sets ───

  async findAdGroupById(
    id: string,
  ): Promise<(AdGroupWithHierarchy & { ads: Ad[]; keywords: Keyword[] }) | null> {
    return this.prisma.adGroup.findUnique({
      where: { id },
      include: {
        campaign: { include: { account: { include: { connection: true } } } },
        ads: { orderBy: { name: 'asc' } },
        keywords: { orderBy: { text: 'asc' } },
      },
    });
  }

  async createAdGroupRecord(input: {
    campaignId: string;
    platform: Platform;
    externalId: string;
    name: string;
    dailyBudgetMicros?: bigint | null;
    lifetimeBudgetMicros?: bigint | null;
    bidAmountMicros?: bigint | null;
    targeting?: Prisma.InputJsonValue;
    adSchedule?: Prisma.InputJsonValue;
    platformConfig?: Prisma.InputJsonValue;
  }): Promise<AdGroup> {
    return this.prisma.adGroup.create({
      data: {
        campaignId: input.campaignId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        status: PrismaEntityStatus.PAUSED,
        dailyBudgetMicros: input.dailyBudgetMicros ?? null,
        lifetimeBudgetMicros: input.lifetimeBudgetMicros ?? null,
        bidAmountMicros: input.bidAmountMicros ?? null,
        targeting: input.targeting ?? Prisma.JsonNull,
        adSchedule: input.adSchedule ?? Prisma.JsonNull,
        platformConfig: input.platformConfig ?? Prisma.JsonNull,
        learningStatus: input.platform === 'META' ? 'LEARNING' : null,
      },
    });
  }

  async updateAdGroupStatus(id: string, status: EntityStatus): Promise<AdGroup> {
    return this.prisma.adGroup.update({
      where: { id },
      data: { status: status as PrismaEntityStatus },
    });
  }

  async updateAdGroupBudget(
    id: string,
    data: {
      dailyBudgetMicros?: bigint;
      lifetimeBudgetMicros?: bigint;
      bidAmountMicros?: bigint;
    },
  ): Promise<AdGroup> {
    return this.prisma.adGroup.update({
      where: { id },
      data,
    });
  }

  async updateAdGroupSchedule(id: string, adSchedule: Prisma.InputJsonValue): Promise<AdGroup> {
    return this.prisma.adGroup.update({
      where: { id },
      data: { adSchedule },
    });
  }

  async updateAdGroupTargeting(id: string, targeting: Prisma.InputJsonValue): Promise<AdGroup> {
    return this.prisma.adGroup.update({
      where: { id },
      data: { targeting },
    });
  }

  // ─── Ads & Creatives ───

  async findAdById(id: string): Promise<AdWithHierarchy | null> {
    return this.prisma.ad.findUnique({
      where: { id },
      include: {
        creative: true,
        adGroup: {
          include: { campaign: { include: { account: { include: { connection: true } } } } },
        },
      },
    });
  }

  async createAdRecord(input: {
    adGroupId: string;
    creativeId?: string | null;
    platform: Platform;
    externalId: string;
    name: string;
  }): Promise<Ad> {
    return this.prisma.ad.create({
      data: {
        adGroupId: input.adGroupId,
        creativeId: input.creativeId ?? null,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        status: PrismaEntityStatus.PAUSED,
      },
    });
  }

  async updateAdStatus(id: string, status: EntityStatus): Promise<Ad> {
    return this.prisma.ad.update({
      where: { id },
      data: { status: status as PrismaEntityStatus },
    });
  }

  async listCreatives(
    query: CreativesListQuery,
  ): Promise<{ items: Creative[]; nextCursor: string | null }> {
    const where: Prisma.CreativeWhereInput = {
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.type ? { type: query.type as CreativeType } : {}),
    };

    const rows = await this.prisma.creative.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore && items.length > 0 ? (items[items.length - 1]?.id ?? null) : null;
    return { items, nextCursor };
  }

  async findCreativeById(id: string): Promise<Creative | null> {
    return this.prisma.creative.findUnique({ where: { id } });
  }

  async findCreativesByIds(ids: readonly string[]): Promise<Creative[]> {
    if (ids.length === 0) return [];
    return this.prisma.creative.findMany({ where: { id: { in: [...ids] } } });
  }

  async createCreative(
    platform: Platform,
    input: CreateCreativeRequest,
  ): Promise<Creative> {
    return this.prisma.creative.create({
      data: {
        accountId: input.accountId,
        platform,
        type: input.type as CreativeType,
        name: input.name,
        headline: input.headline ?? null,
        body: input.body ?? null,
        callToAction: input.callToAction ?? null,
        landingUrl: input.landingUrl ?? null,
        mediaUrl: input.mediaUrl ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        assets: input.assets ? (input.assets as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
  }

  async createPublishedCreativeRecord(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    type: string;
    name: string;
    headline?: string | null;
    body?: string | null;
    callToAction?: string | null;
    landingUrl?: string | null;
    mediaUrl?: string | null;
    assets?: Prisma.InputJsonValue;
  }): Promise<Creative> {
    return this.prisma.creative.create({
      data: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        type: input.type as CreativeType,
        name: input.name,
        headline: input.headline ?? null,
        body: input.body ?? null,
        callToAction: input.callToAction ?? null,
        landingUrl: input.landingUrl ?? null,
        mediaUrl: input.mediaUrl ?? null,
        assets: input.assets ?? Prisma.JsonNull,
      },
    });
  }

  // ─── Keywords & Negative Keywords ───

  async listKeywordsByAdGroup(adGroupId: string): Promise<Keyword[]> {
    return this.prisma.keyword.findMany({
      where: { adGroupId },
      orderBy: { text: 'asc' },
    });
  }

  async createKeywords(
    adGroupId: string,
    items: ReadonlyArray<{ externalId: string; text: string; matchType: string }>,
  ): Promise<Keyword[]> {
    const results: Keyword[] = [];
    for (const kw of items) {
      const saved = await this.prisma.keyword.upsert({
        where: { adGroupId_externalId: { adGroupId, externalId: kw.externalId } },
        update: { text: kw.text, matchType: kw.matchType, status: PrismaEntityStatus.ACTIVE },
        create: {
          adGroupId,
          externalId: kw.externalId,
          text: kw.text,
          matchType: kw.matchType,
          status: PrismaEntityStatus.ACTIVE,
        },
      });
      results.push(saved);
    }
    return results;
  }

  async findKeywordById(id: string): Promise<KeywordWithHierarchy | null> {
    return this.prisma.keyword.findUnique({
      where: { id },
      include: {
        adGroup: {
          include: { campaign: { include: { account: { include: { connection: true } } } } },
        },
      },
    });
  }

  async findKeywordInCampaign(
    campaignId: string,
    accountId: string,
    target: { id: string } | { text: string },
  ): Promise<(Keyword & { adGroup: { externalId: string } }) | null> {
    const matches = await this.prisma.keyword.findMany({
      where: {
        adGroup: { campaignId, campaign: { accountId } },
        ...('id' in target ? { id: target.id } : {
          text: { equals: target.text, mode: 'insensitive' },
        }),
      },
      include: {
        adGroup: { select: { externalId: true } },
      },
      take: 2,
    });
    return matches.length === 1 ? matches[0]! : null;
  }

  async updateKeywordStatus(id: string, status: EntityStatus): Promise<Keyword> {
    return this.prisma.keyword.update({
      where: { id },
      data: { status: status as PrismaEntityStatus },
    });
  }

  async listNegativeKeywords(campaignId: string): Promise<NegativeKeyword[]> {
    return this.prisma.negativeKeyword.findMany({
      where: { campaignId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsertNegativeKeywords(
    campaignId: string,
    items: ReadonlyArray<{ externalId: string; text: string; matchType: string; source: string }>,
  ): Promise<NegativeKeyword[]> {
    const results: NegativeKeyword[] = [];
    for (const item of items) {
      const saved = await this.prisma.negativeKeyword.upsert({
        where: {
          campaignId_text_matchType: {
            campaignId,
            text: item.text,
            matchType: item.matchType,
          },
        },
        update: { externalId: item.externalId, source: item.source },
        create: {
          campaignId,
          externalId: item.externalId,
          text: item.text,
          matchType: item.matchType,
          source: item.source,
        },
      });
      results.push(saved);
    }
    return results;
  }

  async findNegativeKeywordById(id: string): Promise<NegativeKeyword | null> {
    return this.prisma.negativeKeyword.findUnique({ where: { id } });
  }

  async deleteNegativeKeyword(id: string): Promise<void> {
    await this.prisma.negativeKeyword.delete({ where: { id } });
  }
}
