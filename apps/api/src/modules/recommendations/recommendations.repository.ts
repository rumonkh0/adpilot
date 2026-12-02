import { Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class RecommendationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findLatestMetricDate(): Promise<Date | null> {
    const latest = await this.prisma.metricDaily.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    return latest?.date ?? null;
  }

  async findActiveCampaignsWithAccount(filter: {
    platform?: Platform;
    accountId?: string;
  }) {
    return this.prisma.campaign.findMany({
      where: {
        status: 'ACTIVE',
        ...(filter.platform ? { platform: filter.platform } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
      },
      include: { account: { select: { id: true, currency: true } } },
    });
  }

  async findCampaignMetricsDaily(campaignIds: string[], from: string, to: string) {
    return this.prisma.metricDaily.findMany({
      where: {
        entityType: 'CAMPAIGN',
        entityId: { in: campaignIds },
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
      },
    });
  }

  async findCampaignMetadataByIds(campaignIds: string[]) {
    return this.prisma.campaign.findMany({
      where: { id: { in: campaignIds } },
      select: { id: true, name: true, accountId: true, account: { select: { currency: true } } },
    });
  }

  async findActiveAdsByCreativeIds(creativeIds: string[]) {
    return this.prisma.ad.findMany({
      where: { creativeId: { in: creativeIds }, status: 'ACTIVE' },
      include: {
        adGroup: { include: { campaign: { select: { accountId: true } } } },
      },
    });
  }
}
