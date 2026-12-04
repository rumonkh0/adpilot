import { BreakdownType, EntityStatus, EntityType, Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  Ad,
  AdAccount,
  AdGroup,
  Annotation,
  AuctionInsight,
  BreakdownType as PrismaBreakdownType,
  Campaign,
  Creative,
  CreativeType,
  EntityStatus as PrismaEntityStatus,
  EntityType as PrismaEntityType,
  ExchangeRate,
  Keyword,
  MetricBreakdown,
  MetricDaily,
  Order,
  Prisma,
  SearchTerm,
  TouchPoint,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface MetricScopeFilter {
  readonly platform?: Platform;
  readonly accountId?: string;
  readonly campaignId?: string;
  readonly adGroupId?: string;
}

@Injectable()
export class AnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAccounts(filter: MetricScopeFilter): Promise<AdAccount[]> {
    return this.prisma.adAccount.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { id: filter.accountId } : {}),
      },
      orderBy: { externalId: 'asc' },
    });
  }

  async findLatestMetricDate(filter: MetricScopeFilter): Promise<Date | null> {
    const agg = await this.prisma.metricDaily.aggregate({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
        ...(filter.campaignId ? { campaignId: filter.campaignId } : {}),
      },
      _max: { date: true },
    });
    return agg._max.date;
  }

  async findMetricDailyRows(params: {
    filter: MetricScopeFilter;
    entityType: EntityType;
    from: string;
    to: string;
    entityId?: string;
  }): Promise<MetricDaily[]> {
    const where: Prisma.MetricDailyWhereInput = {
      entityType: params.entityType as PrismaEntityType,
      date: {
        gte: new Date(`${params.from}T00:00:00.000Z`),
        lte: new Date(`${params.to}T00:00:00.000Z`),
      },
      ...(params.filter.platform ? { platform: params.filter.platform } : {}),
      ...(params.filter.accountId ? { accountId: params.filter.accountId } : {}),
      ...(params.filter.campaignId ? { campaignId: params.filter.campaignId } : {}),
      ...(params.entityId ? { entityId: params.entityId } : {}),
    };

    return this.prisma.metricDaily.findMany({
      where,
      orderBy: [{ date: 'asc' }, { entityId: 'asc' }],
    });
  }

  async findCampaigns(
    filter: MetricScopeFilter,
    status?: EntityStatus,
    q?: string,
  ): Promise<Array<Campaign & { account: AdAccount }>> {
    return this.prisma.campaign.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
        ...(filter.campaignId ? { id: filter.campaignId } : {}),
        ...(status ? { status: status as PrismaEntityStatus } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      include: { account: true },
      orderBy: { name: 'asc' },
    });
  }

  async findAdGroups(
    filter: MetricScopeFilter,
    parentId?: string,
    status?: EntityStatus,
    q?: string,
  ): Promise<Array<AdGroup & { campaign: Campaign & { account: AdAccount } }>> {
    const campaignId = parentId ?? filter.campaignId;
    return this.prisma.adGroup.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.adGroupId ? { id: filter.adGroupId } : {}),
        ...(campaignId ? { campaignId } : {}),
        ...(filter.accountId ? { campaign: { accountId: filter.accountId } } : {}),
        ...(status ? { status: status as PrismaEntityStatus } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      include: { campaign: { include: { account: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async findAds(
    filter: MetricScopeFilter,
    parentId?: string,
    status?: EntityStatus,
    q?: string,
  ): Promise<
    Array<
      Ad & {
        creative: Creative | null;
        adGroup: AdGroup & { campaign: Campaign & { account: AdAccount } };
      }
    >
  > {
    const adGroupId = parentId ?? filter.adGroupId;
    return this.prisma.ad.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(adGroupId ? { adGroupId } : {}),
        ...(filter.campaignId ? { adGroup: { campaignId: filter.campaignId } } : {}),
        ...(filter.accountId
          ? { adGroup: { campaign: { accountId: filter.accountId } } }
          : {}),
        ...(status ? { status: status as PrismaEntityStatus } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      include: {
        creative: true,
        adGroup: { include: { campaign: { include: { account: true } } } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findKeywords(
    filter: MetricScopeFilter,
    parentId?: string,
    status?: EntityStatus,
    q?: string,
  ): Promise<Array<Keyword & { adGroup: AdGroup & { campaign: Campaign & { account: AdAccount } } }>> {
    return this.prisma.keyword.findMany({
      where: {
        ...(filter.adGroupId ? { adGroupId: filter.adGroupId } : {}),
        ...(parentId
          ? {
              OR: [{ adGroupId: parentId }, { adGroup: { campaignId: parentId } }],
            }
          : {}),
        ...(filter.campaignId ? { adGroup: { campaignId: filter.campaignId } } : {}),
        ...(filter.accountId
          ? { adGroup: { campaign: { accountId: filter.accountId } } }
          : {}),
        ...(status ? { status: status as PrismaEntityStatus } : {}),
        ...(q ? { text: { contains: q, mode: 'insensitive' } } : {}),
      },
      include: {
        adGroup: { include: { campaign: { include: { account: true } } } },
      },
      orderBy: { text: 'asc' },
    });
  }

  async findCreatives(
    filter: MetricScopeFilter,
    type?: CreativeType,
  ): Promise<Array<Creative & { account: AdAccount; ads: Ad[] }>> {
    return this.prisma.creative.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
        ...(type ? { type } : {}),
      },
      include: { account: true, ads: true },
      orderBy: { name: 'asc' },
    });
  }

  async findBreakdownRows(params: {
    filter: MetricScopeFilter;
    breakdownType: BreakdownType;
    from: string;
    to: string;
  }): Promise<MetricBreakdown[]> {
    return this.prisma.metricBreakdown.findMany({
      where: {
        breakdownType: params.breakdownType as PrismaBreakdownType,
        entityType: PrismaEntityType.CAMPAIGN,
        date: {
          gte: new Date(`${params.from}T00:00:00.000Z`),
          lte: new Date(`${params.to}T00:00:00.000Z`),
        },
        ...(params.filter.platform ? { platform: params.filter.platform } : {}),
        ...(params.filter.accountId ? { accountId: params.filter.accountId } : {}),
        ...(params.filter.campaignId ? { campaignId: params.filter.campaignId } : {}),
      },
    });
  }

  async findSearchTermRows(params: {
    filter: MetricScopeFilter;
    from: string;
    to: string;
    q?: string;
  }): Promise<SearchTerm[]> {
    return this.prisma.searchTerm.findMany({
      where: {
        date: {
          gte: new Date(`${params.from}T00:00:00.000Z`),
          lte: new Date(`${params.to}T00:00:00.000Z`),
        },
        ...(params.filter.campaignId ? { campaignId: params.filter.campaignId } : {}),
        ...(params.filter.adGroupId ? { adGroupId: params.filter.adGroupId } : {}),
        ...(params.filter.accountId ? { campaign: { accountId: params.filter.accountId } } : {}),
        ...(params.q ? { term: { contains: params.q, mode: 'insensitive' } } : {}),
      },
    });
  }

  async findAuctionInsightRows(params: {
    filter: MetricScopeFilter;
    from: string;
    to: string;
  }): Promise<AuctionInsight[]> {
    return this.prisma.auctionInsight.findMany({
      where: {
        date: {
          gte: new Date(`${params.from}T00:00:00.000Z`),
          lte: new Date(`${params.to}T00:00:00.000Z`),
        },
        ...(params.filter.campaignId ? { campaignId: params.filter.campaignId } : {}),
        ...(params.filter.accountId ? { campaign: { accountId: params.filter.accountId } } : {}),
      },
    });
  }

  async findOrdersWithTouchpoints(
    from: string,
    to: string,
  ): Promise<Array<Order & { touchpoints: TouchPoint[] }>> {
    return this.prisma.order.findMany({
      where: {
        orderedAt: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T23:59:59.999Z`),
        },
      },
      include: {
        touchpoints: {
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  async findAnnotations(from: string, to: string, platform?: Platform): Promise<Annotation[]> {
    return this.prisma.annotation.findMany({
      where: {
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
        ...(platform ? { OR: [{ platform }, { platform: null }] } : {}),
      },
      orderBy: { date: 'asc' },
    });
  }

  async countOpenAlerts(): Promise<{ open: number; critical: number }> {
    const [open, critical] = await Promise.all([
      this.prisma.alert.count({ where: { status: 'OPEN' } }),
      this.prisma.alert.count({ where: { status: 'OPEN', severity: 'CRITICAL' } }),
    ]);
    return { open, critical };
  }

  async findExchangeRates(): Promise<ExchangeRate[]> {
    return this.prisma.exchangeRate.findMany({
      orderBy: [{ fromCurrency: 'asc' }, { toCurrency: 'asc' }],
    });
  }
}
