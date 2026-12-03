import {
  AuctionInsightsResponseSchema,
  BreakdownResponseSchema,
  CampaignsAnalyticsResponseSchema,
  CreativeFatigueResponseSchema,
  CreativesAnalyticsResponseSchema,
  OverviewResponseSchema,
  QualityScoreResponseSchema,
  SearchTermsResponseSchema,
  TimeseriesResponseSchema,
  type AuctionInsightsResponse,
  type BreakdownQueryType,
  type BreakdownResponse,
  type CampaignTableLevel,
  type CampaignsAnalyticsResponse,
  type CreativeFatigueResponse,
  type CreativesAnalyticsResponse,
  type EntityStatus,
  type OverviewResponse,
  type Platform,
  type QualityScoreResponse,
  type SearchTermsResponse,
  type TimeseriesResponse,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';

export interface CampaignsQueryInput {
  level: CampaignTableLevel;
  status?: EntityStatus;
  parentId?: string;
  q?: string;
  sort: string;
  order: 'asc' | 'desc';
  cursor?: string;
  limit?: number;
}

export const channelsApi = {
  getOverview(
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<OverviewResponse> {
    return apiClient.get(
      '/analytics/overview',
      OverviewResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        compareTo: filters.compareTo,
      },
      signal,
    );
  },

  getTimeseries(
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<TimeseriesResponse> {
    return apiClient.get(
      '/analytics/timeseries',
      TimeseriesResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        compareTo: filters.compareTo,
        groupBy: 'none',
      },
      signal,
    );
  },

  getCampaigns(
    platform: Platform,
    filters: GlobalFilters,
    params: CampaignsQueryInput,
    signal?: AbortSignal,
  ): Promise<CampaignsAnalyticsResponse> {
    return apiClient.get(
      '/analytics/campaigns',
      CampaignsAnalyticsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        compareTo: filters.compareTo,
        level: params.level,
        status: params.status,
        parentId: params.parentId,
        q: params.q,
        sort: params.sort,
        order: params.order,
        cursor: params.cursor,
        limit: params.limit ?? 50,
      },
      signal,
    );
  },

  getBreakdown(
    platform: Platform,
    filters: GlobalFilters,
    type: BreakdownQueryType,
    metric: 'costMicros' | 'clicks' | 'conversions' | 'roas',
    signal?: AbortSignal,
  ): Promise<BreakdownResponse> {
    return apiClient.get(
      '/analytics/breakdown',
      BreakdownResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        type,
        metric,
      },
      signal,
    );
  },

  getSearchTerms(
    platform: Platform,
    filters: GlobalFilters,
    params: { wasteOnly: boolean; q?: string; cursor?: string },
    signal?: AbortSignal,
  ): Promise<SearchTermsResponse> {
    return apiClient.get(
      '/analytics/search-terms',
      SearchTermsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        wasteOnly: params.wasteOnly,
        q: params.q,
        cursor: params.cursor,
        limit: 50,
      },
      signal,
    );
  },

  getQualityScore(
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<QualityScoreResponse> {
    return apiClient.get(
      '/analytics/quality-score',
      QualityScoreResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
      },
      signal,
    );
  },

  getAuctionInsights(
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<AuctionInsightsResponse> {
    return apiClient.get(
      '/analytics/auction-insights',
      AuctionInsightsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
      },
      signal,
    );
  },

  getCreatives(
    platform: Platform,
    filters: GlobalFilters,
    params: { type?: string; cursor?: string },
    signal?: AbortSignal,
  ): Promise<CreativesAnalyticsResponse> {
    return apiClient.get(
      '/analytics/creatives',
      CreativesAnalyticsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        type: params.type,
        cursor: params.cursor,
        limit: 24,
      },
      signal,
    );
  },

  getCreativeFatigue(
    platform: Platform,
    filters: GlobalFilters,
    minSeverity?: 'INFO' | 'WARNING' | 'CRITICAL',
    signal?: AbortSignal,
  ): Promise<CreativeFatigueResponse> {
    return apiClient.get(
      '/analytics/creative-fatigue',
      CreativeFatigueResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        accountId: filters.accountId,
        minSeverity,
      },
      signal,
    );
  },
};
