import {
  AdPerformanceEntityParams,
  AdPerformanceResponse,
  BreakdownType,
  EntityStatus,
  EntityType,
  Platform,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  Ad,
  AdAccount,
  AdGroup,
  AdProductLink,
  Annotation,
  AuctionInsight,
  BreakdownType as PrismaBreakdownType,
  BudgetPlan,
  Campaign,
  Creative,
  CreativeType,
  Customer,
  EntityStatus as PrismaEntityStatus,
  EntityType as PrismaEntityType,
  ExchangeRate,
  Keyword,
  MetricBreakdown,
  MetricDaily,
  Order,
  OrderItem,
  Prisma,
  Product,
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

  private async hasNonDemoAccounts(filter: MetricScopeFilter): Promise<boolean> {
    if (filter.accountId || typeof this.prisma.adAccount?.count !== 'function') {
      return false;
    }
    const count = await this.prisma.adAccount.count({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        connection: { mode: { in: ['LIVE', 'SANDBOX'] } },
      },
    });
    return count > 0;
  }

  async findAccounts(filter: MetricScopeFilter): Promise<AdAccount[]> {
    const excludeDemo = await this.hasNonDemoAccounts(filter);
    return this.prisma.adAccount.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { id: filter.accountId } : {}),
        ...(excludeDemo ? { connection: { mode: { in: ['LIVE', 'SANDBOX'] } } } : {}),
        ...(filter.campaignId || filter.adGroupId ? {
          campaigns: {
            some: {
              id: filter.campaignId,
              adGroups: filter.adGroupId ? { some: { id: filter.adGroupId } } : undefined,
            },
          },
        } : {}),
      },
      orderBy: { externalId: 'asc' },
    });
  }

  private async metricScope(
    filter: MetricScopeFilter,
    entityType?: EntityType,
    entityId?: string,
  ): Promise<Prisma.MetricDailyWhereInput> {
    const excludeDemo = await this.hasNonDemoAccounts(filter);
    const where: Prisma.MetricDailyWhereInput = {
      platform: filter.platform,
      accountId: filter.accountId,
      campaignId: filter.campaignId,
      entityType: entityType ?? (filter.adGroupId ? PrismaEntityType.AD_GROUP : undefined),
      entityId,
      ...(excludeDemo
        ? { account: { connection: { mode: { in: ['LIVE', 'SANDBOX'] } } } }
        : {}),
    };
    if (!filter.adGroupId) return where;

    const adGroupId = filter.adGroupId;
    if (entityType === 'AD' || entityType === 'KEYWORD') {
      const children = entityType === 'AD'
        ? await this.prisma.ad.findMany({ where: { adGroupId, id: entityId }, select: { id: true } })
        : await this.prisma.keyword.findMany({ where: { adGroupId, id: entityId }, select: { id: true } });
      where.entityId = { in: children.map(({ id }) => id) };
    } else if ((!entityType || entityType === 'AD_GROUP') && (!entityId || entityId === adGroupId)) {
      where.entityId = adGroupId;
    } else {
      // Broader facts cannot be scoped to a single group.
      where.entityId = { in: [] };
    }
    return where;
  }

  async findLatestMetricDate(
    filter: MetricScopeFilter,
    entityType?: EntityType,
    entityId?: string,
  ): Promise<Date | null> {
    const agg = await this.prisma.metricDaily.aggregate({
      where: await this.metricScope(filter, entityType, entityId),
      _max: { date: true },
    });
    return agg._max.date;
  }

  async findAdPerformanceEntity(type: AdPerformanceEntityParams['type'], id: string)
    : Promise<AdPerformanceResponse['entity'] | null> {
    const campaignInclude = { account: true } as const;
    const ad = type === 'AD' ? await this.prisma.ad.findUnique({
      where: { id },
      include: { adGroup: { include: { campaign: { include: campaignInclude } } } },
    }) : null;
    const group = type === 'AD' ? ad?.adGroup : await this.prisma.adGroup.findUnique({
      where: { id },
      include: { campaign: { include: campaignInclude } },
    });
    if (!group) return null;
    const entity = ad ?? group;
    const { campaign } = group;
    return {
      type, id, name: entity.name, externalId: entity.externalId,
      platform: entity.platform, status: entity.status,
      accountId: campaign.account.id, accountName: campaign.account.name,
      campaignId: campaign.id, campaignName: campaign.name,
      adGroup: ad ? { id: group.id, name: group.name } : null,
    };
  }

  async findLatestMetricDateInRange(
    filter: MetricScopeFilter,
    from: string,
    to: string,
  ): Promise<Date | null> {
    const agg = await this.prisma.metricDaily.aggregate({
      where: {
        entityType: PrismaEntityType.CAMPAIGN,
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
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
      ...await this.metricScope(params.filter, params.entityType, params.entityId),
      date: {
        gte: new Date(`${params.from}T00:00:00.000Z`),
        lte: new Date(`${params.to}T00:00:00.000Z`),
      },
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
    const excludeDemo = await this.hasNonDemoAccounts(filter);
    return this.prisma.campaign.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
        ...(filter.campaignId ? { id: filter.campaignId } : {}),
        ...(excludeDemo ? { account: { connection: { mode: { in: ['LIVE', 'SANDBOX'] } } } } : {}),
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
    if (parentId && filter.adGroupId && parentId !== filter.adGroupId) return [];
    return this.prisma.ad.findMany({
      where: {
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(adGroupId ? { adGroupId } : {}),
        adGroup: {
          campaignId: filter.campaignId,
          campaign: { accountId: filter.accountId },
        },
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
  }): Promise<Array<SearchTerm & { campaign: { accountId: string } }>> {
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
      include: {
        campaign: { select: { accountId: true } },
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
    startUtc: Date,
    endUtc: Date,
  ): Promise<Array<Order & { touchpoints: TouchPoint[] }>> {
    return this.prisma.order.findMany({
      where: {
        orderedAt: {
          gte: startUtc,
          lte: endUtc,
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

  async findRecognizedOrderItemsInRange(
    startUtc: Date,
    endUtc: Date,
  ): Promise<Array<OrderItem & { order: { currency: string }; product: Product | null }>> {
    return this.prisma.orderItem.findMany({
      where: {
        order: {
          status: { in: ['COMPLETED', 'PROCESSING'] },
          orderedAt: { gte: startUtc, lte: endUtc },
        },
      },
      include: {
        order: { select: { currency: true } },
        product: true,
      },
    });
  }

  async findAllActiveProducts(): Promise<Product[]> {
    return this.prisma.product.findMany({
      where: { isActive: true },
      orderBy: { sku: 'asc' },
    });
  }

  async findAdProductLinks(): Promise<
    Array<
      AdProductLink & {
        ad: { id: string; status: PrismaEntityStatus };
        product: Product;
      }
    >
  > {
    return this.prisma.adProductLink.findMany({
      include: {
        ad: { select: { id: true, status: true } },
        product: true,
      },
    });
  }

  async findBudgetPlansForMonth(yearMonth: string): Promise<BudgetPlan[]> {
    return this.prisma.budgetPlan.findMany({
      where: { yearMonth },
    });
  }

  async findCohortOrders(
    cohortStartUtc: Date,
    endUtc: Date,
  ): Promise<Array<Order & { customer: Customer }>> {
    return this.prisma.order.findMany({
      where: {
        status: { in: ['COMPLETED', 'PROCESSING'] },
        orderedAt: { lte: endUtc },
        customer: {
          firstOrderAt: { gte: cohortStartUtc, lte: endUtc },
        },
      },
      include: { customer: true },
      orderBy: { orderedAt: 'asc' },
    });
  }

  async findRecognizedOrdersInPeriod(
    startUtc: Date,
    endUtc: Date,
  ): Promise<Array<{ isNewCustomer: boolean; currency: string }>> {
    return this.prisma.order.findMany({
      where: {
        status: { in: ['COMPLETED', 'PROCESSING'] },
        orderedAt: { gte: startUtc, lte: endUtc },
      },
      select: { isNewCustomer: true, currency: true },
    });
  }
}
