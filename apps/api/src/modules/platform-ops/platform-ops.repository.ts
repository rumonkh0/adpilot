import { Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  AdAccount,
  AdExtension,
  Audience,
  AudienceKind,
  Campaign,
  Connection,
  ConversionEventLog,
  ConversionTracker,
  ConversionTrackerKind,
  Creative,
  Experiment,
  ExperimentStatus,
  ExtensionKind,
  LeadItem,
  MediaAsset,
  MediaKind,
  Prisma,
  ProductCatalog,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type AccountWithConn = AdAccount & { connection: Connection };

@Injectable()
export class PlatformOpsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAccountWithConnection(accountId: string): Promise<AccountWithConn | null> {
    return this.prisma.adAccount.findUnique({
      where: { id: accountId },
      include: { connection: true },
    });
  }

  async findCampaignById(id: string): Promise<Campaign | null> {
    return this.prisma.campaign.findUnique({ where: { id } });
  }

  // ─── Media & Creative Publishing ───

  async listMediaAssets(filters: { accountId?: string; kind?: string }): Promise<MediaAsset[]> {
    return this.prisma.mediaAsset.findMany({
      where: {
        ...(filters.accountId ? { accountId: filters.accountId } : {}),
        ...(filters.kind ? { kind: filters.kind as MediaKind } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findMediaAssetById(id: string): Promise<MediaAsset | null> {
    return this.prisma.mediaAsset.findUnique({ where: { id } });
  }

  async upsertMediaAsset(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    kind: 'IMAGE' | 'VIDEO';
    name: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    url?: string | null;
    thumbnailUrl?: string | null;
  }): Promise<MediaAsset> {
    return this.prisma.mediaAsset.upsert({
      where: {
        accountId_externalId: { accountId: input.accountId, externalId: input.externalId },
      },
      update: {
        name: input.name,
        url: input.url ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
      },
      create: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        kind: input.kind as MediaKind,
        name: input.name,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
        url: input.url ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
      },
    });
  }

  async findCreativeWithAccount(
    id: string,
  ): Promise<(Creative & { account: AccountWithConn }) | null> {
    return this.prisma.creative.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  async updateCreativePublished(
    id: string,
    externalId: string,
    mediaUrl?: string | null,
  ): Promise<Creative> {
    return this.prisma.creative.update({
      where: { id },
      data: {
        externalId,
        ...(mediaUrl !== undefined ? { mediaUrl } : {}),
      },
    });
  }

  // ─── Audiences ───

  async listAudiences(accountId?: string): Promise<Audience[]> {
    return this.prisma.audience.findMany({
      where: accountId ? { accountId } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async findAudienceWithAccount(
    id: string,
  ): Promise<(Audience & { account: AccountWithConn }) | null> {
    return this.prisma.audience.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  async upsertAudience(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    name: string;
    kind: 'CUSTOM_LIST' | 'WEBSITE_REMARKETING' | 'LOOKALIKE';
    description?: string | null;
    sourceAudienceId?: string | null;
    lookalikeSpec?: Prisma.InputJsonValue;
    memberCount: number;
  }): Promise<Audience> {
    return this.prisma.audience.upsert({
      where: {
        accountId_externalId: { accountId: input.accountId, externalId: input.externalId },
      },
      update: {
        name: input.name,
        description: input.description ?? null,
        memberCount: input.memberCount,
      },
      create: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        kind: input.kind as AudienceKind,
        description: input.description ?? null,
        sourceAudienceId: input.sourceAudienceId ?? null,
        lookalikeSpec: input.lookalikeSpec ?? Prisma.JsonNull,
        memberCount: input.memberCount,
      },
    });
  }

  async incrementAudienceMemberCount(id: string, delta: number): Promise<Audience> {
    return this.prisma.audience.update({
      where: { id },
      data: { memberCount: { increment: delta } },
    });
  }

  // ─── Conversion Trackers & Server Events ───

  async listConversionTrackers(accountId?: string): Promise<ConversionTracker[]> {
    return this.prisma.conversionTracker.findMany({
      where: accountId ? { accountId } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async findTrackerWithAccount(
    id: string,
  ): Promise<(ConversionTracker & { account: AccountWithConn }) | null> {
    return this.prisma.conversionTracker.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  async upsertConversionTracker(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    name: string;
    kind: 'PIXEL' | 'CUSTOM_CONVERSION' | 'GOOGLE_CONVERSION_ACTION';
    category?: string | null;
    config?: Prisma.InputJsonValue;
  }): Promise<ConversionTracker> {
    return this.prisma.conversionTracker.upsert({
      where: {
        accountId_externalId: { accountId: input.accountId, externalId: input.externalId },
      },
      update: {
        name: input.name,
        category: input.category ?? null,
      },
      create: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        kind: input.kind as ConversionTrackerKind,
        category: input.category ?? null,
        config: input.config ?? Prisma.JsonNull,
      },
    });
  }

  async findExistingEventDedupeKeys(dedupeKeys: readonly string[]): Promise<Set<string>> {
    if (dedupeKeys.length === 0) return new Set();
    const rows = await this.prisma.conversionEventLog.findMany({
      where: { dedupeKey: { in: [...dedupeKeys] }, status: { not: 'FAILED' } },
      select: { dedupeKey: true },
    });
    return new Set(rows.map((r) => r.dedupeKey));
  }

  async createConversionEventLogs(
    items: ReadonlyArray<{
      trackerId: string;
      platform: Platform;
      dedupeKey: string;
      eventName: string;
      eventTime: Date;
      valueMicros: bigint;
      currency: string;
      clickId?: string | null;
      orderId?: string | null;
      status: string;
      rawResponse?: Prisma.InputJsonValue | null;
    }>,
  ): Promise<ConversionEventLog[]> {
    const created: ConversionEventLog[] = [];
    for (const item of items) {
      const row = await this.prisma.conversionEventLog.upsert({
        where: { dedupeKey: item.dedupeKey },
        create: {
          trackerId: item.trackerId,
          platform: item.platform,
          dedupeKey: item.dedupeKey,
          eventName: item.eventName,
          eventTime: item.eventTime,
          valueMicros: item.valueMicros,
          currency: item.currency,
          clickId: item.clickId ?? null,
          orderId: item.orderId ?? null,
          status: item.status,
          rawResponse: item.rawResponse ?? Prisma.JsonNull,
        },
        update: {
          eventName: item.eventName,
          eventTime: item.eventTime,
          valueMicros: item.valueMicros,
          currency: item.currency,
          clickId: item.clickId ?? null,
          orderId: item.orderId ?? null,
          status: item.status,
          rawResponse: item.rawResponse ?? Prisma.JsonNull,
        },
      });
      created.push(row);
    }
    return created;
  }

  // ─── Extensions, Leads, Catalogs & Experiments ───

  async listExtensions(filters: {
    accountId?: string;
    campaignId?: string;
  }): Promise<AdExtension[]> {
    return this.prisma.adExtension.findMany({
      where: {
        ...(filters.accountId ? { accountId: filters.accountId } : {}),
        ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findExtensionWithAccount(
    id: string,
  ): Promise<(AdExtension & { account: AccountWithConn }) | null> {
    return this.prisma.adExtension.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  async createExtension(input: {
    accountId: string;
    campaignId?: string | null;
    platform: Platform;
    externalId: string;
    kind: 'SITELINK' | 'CALLOUT' | 'GOOGLE_LEAD_FORM' | 'META_INSTANT_FORM';
    name: string;
    spec: Prisma.InputJsonValue;
  }): Promise<AdExtension> {
    return this.prisma.adExtension.create({
      data: {
        accountId: input.accountId,
        campaignId: input.campaignId ?? null,
        platform: input.platform,
        externalId: input.externalId,
        kind: input.kind as ExtensionKind,
        name: input.name,
        spec: input.spec,
      },
    });
  }

  async findAdIdsByExternalIds(
    accountId: string,
    externalIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (externalIds.length === 0) return new Map();
    const ads = await this.prisma.ad.findMany({
      where: {
        externalId: { in: [...externalIds] },
        adGroup: { campaign: { accountId } },
      },
      select: { id: true, externalId: true },
    });
    return new Map(ads.map((a) => [a.externalId, a.id]));
  }

  async upsertLeadItems(
    extensionId: string,
    platform: Platform,
    leads: ReadonlyArray<{
      externalId: string;
      submittedAt: Date;
      fieldData: Prisma.InputJsonValue;
      campaignId?: string | null;
      adId?: string | null;
    }>,
  ): Promise<LeadItem[]> {
    const saved: LeadItem[] = [];
    for (const l of leads) {
      const row = await this.prisma.leadItem.upsert({
        where: {
          extensionId_externalId: { extensionId, externalId: l.externalId },
        },
        update: {
          fieldData: l.fieldData,
          syncedAt: new Date(),
        },
        create: {
          extensionId,
          platform,
          externalId: l.externalId,
          submittedAt: l.submittedAt,
          fieldData: l.fieldData,
          campaignId: l.campaignId ?? null,
          adId: l.adId ?? null,
        },
      });
      saved.push(row);
    }
    return saved;
  }

  async listLeads(extensionId?: string): Promise<LeadItem[]> {
    return this.prisma.leadItem.findMany({
      where: extensionId ? { extensionId } : {},
      orderBy: { submittedAt: 'desc' },
    });
  }

  async listCatalogs(accountId?: string): Promise<ProductCatalog[]> {
    return this.prisma.productCatalog.findMany({
      where: accountId ? { accountId } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsertCatalog(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    name: string;
    itemCount: number;
    productSets: Prisma.InputJsonValue;
  }): Promise<ProductCatalog> {
    return this.prisma.productCatalog.upsert({
      where: {
        accountId_externalId: { accountId: input.accountId, externalId: input.externalId },
      },
      update: {
        name: input.name,
        itemCount: input.itemCount,
        productSets: input.productSets,
      },
      create: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        itemCount: input.itemCount,
        productSets: input.productSets,
      },
    });
  }

  async listExperiments(accountId?: string): Promise<Experiment[]> {
    return this.prisma.experiment.findMany({
      where: accountId ? { accountId } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async createExperiment(input: {
    accountId: string;
    platform: Platform;
    externalId: string;
    name: string;
    controlCampaignId: string;
    treatmentCampaignId: string;
    trafficSplitPct: number;
    startDate?: Date | null;
    endDate?: Date | null;
    hypothesis?: string | null;
  }): Promise<Experiment> {
    return this.prisma.experiment.create({
      data: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        status: ExperimentStatus.PAUSED,
        controlCampaignId: input.controlCampaignId,
        treatmentCampaignId: input.treatmentCampaignId,
        trafficSplitPct: input.trafficSplitPct,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        hypothesis: input.hypothesis ?? null,
      },
    });
  }
}
