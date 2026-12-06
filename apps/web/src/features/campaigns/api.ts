import {
  AdPerformanceResponseSchema,
  CampaignsAnalyticsResponseSchema,
  TimeseriesResponseSchema,
  type ActivateCampaignRequest,
  type AdPerformanceEntityParams,
  type AdPerformanceResponse,
  type AddNegativeKeywordsRequest,
  type CampaignsAnalyticsResponse,
  type Platform,
  type TimeseriesResponse,
  type UpdateAdGroupBudgetRequest,
  type UpdateCampaignBiddingRequest,
  type UpdateCampaignBudgetRequest,
  type UpdateEntityStatusRequest,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';
import {
  AddNegativeKeywordsResponseSchema,
  CampaignDetailResponseSchema,
  DeleteResponseSchema,
  UpdateAdGroupBudgetResponseSchema,
  UpdateCampaignBiddingResponseSchema,
  UpdateCampaignBudgetResponseSchema,
  UpdateStatusResponseSchema,
  type AddNegativeKeywordsResponse,
  type CampaignDetailResponse,
  type UpdateAdGroupBudgetResponse,
  type UpdateCampaignBiddingResponse,
  type UpdateCampaignBudgetResponse,
  type UpdateStatusResponse,
} from './model';

export const campaignsApi = {
  getAdPerformance(
    entity: AdPerformanceEntityParams,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<AdPerformanceResponse> {
    return apiClient.get(
      `/analytics/entities/${entity.type}/${entity.id}`,
      AdPerformanceResponseSchema,
      { from: filters.from, to: filters.to, compareTo: filters.compareTo },
      signal,
    );
  },

  getAdsInGroup(
    groupId: string,
    filters: GlobalFilters,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<CampaignsAnalyticsResponse> {
    return apiClient.get(
      '/analytics/campaigns',
      CampaignsAnalyticsResponseSchema,
      { level: 'ad', adGroupId: groupId, from: filters.from, to: filters.to, compareTo: 'none', cursor },
      signal,
    );
  },

  getDetail(campaignId: string, signal?: AbortSignal): Promise<CampaignDetailResponse> {
    return apiClient.get(
      `/campaigns/${campaignId}`,
      CampaignDetailResponseSchema,
      undefined,
      signal,
    );
  },

  getTimeseries(
    campaignId: string,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<TimeseriesResponse> {
    return apiClient.get(
      '/analytics/timeseries',
      TimeseriesResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        compareTo: filters.compareTo,
        entityType: 'CAMPAIGN',
        entityId: campaignId,
      },
      signal,
    );
  },

  getCampaignRows(
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<CampaignsAnalyticsResponse> {
    return apiClient.get(
      '/analytics/campaigns',
      CampaignsAnalyticsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        level: 'campaign',
        limit: 200,
      },
      signal,
    );
  },

  getAdGroupRows(
    campaignId: string,
    platform: Platform,
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<CampaignsAnalyticsResponse> {
    return apiClient.get(
      '/analytics/campaigns',
      CampaignsAnalyticsResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        platform,
        level: 'ad_group',
        parentId: campaignId,
        limit: 200,
      },
      signal,
    );
  },

  activateCampaign(
    campaignId: string,
    body: ActivateCampaignRequest,
  ): Promise<UpdateStatusResponse> {
    return apiClient.post(
      `/campaigns/${campaignId}/activate`,
      body,
      UpdateStatusResponseSchema,
    );
  },

  updateCampaignStatus(
    campaignId: string,
    body: UpdateEntityStatusRequest,
  ): Promise<UpdateStatusResponse> {
    return apiClient.patch(
      `/campaigns/${campaignId}/status`,
      body,
      UpdateStatusResponseSchema,
    );
  },

  updateCampaignBudget(
    campaignId: string,
    body: UpdateCampaignBudgetRequest,
  ): Promise<UpdateCampaignBudgetResponse> {
    return apiClient.patch(
      `/campaigns/${campaignId}/budget`,
      body,
      UpdateCampaignBudgetResponseSchema,
    );
  },

  updateCampaignBidding(
    campaignId: string,
    body: UpdateCampaignBiddingRequest,
  ): Promise<UpdateCampaignBiddingResponse> {
    return apiClient.patch(
      `/campaigns/${campaignId}/bidding`,
      body,
      UpdateCampaignBiddingResponseSchema,
    );
  },

  addNegativeKeywords(
    campaignId: string,
    body: AddNegativeKeywordsRequest,
  ): Promise<AddNegativeKeywordsResponse> {
    return apiClient.post(
      `/campaigns/${campaignId}/negative-keywords`,
      body,
      AddNegativeKeywordsResponseSchema,
    );
  },

  removeNegativeKeyword(campaignId: string, negId: string): Promise<{ deleted: true }> {
    return apiClient.delete(
      `/campaigns/${campaignId}/negative-keywords/${negId}`,
      DeleteResponseSchema,
    );
  },

  updateAdGroupStatus(
    adGroupId: string,
    body: UpdateEntityStatusRequest,
  ): Promise<UpdateStatusResponse> {
    return apiClient.patch(
      `/ad-groups/${adGroupId}/status`,
      body,
      UpdateStatusResponseSchema,
    );
  },

  updateAdGroupBudget(
    adGroupId: string,
    body: UpdateAdGroupBudgetRequest,
  ): Promise<UpdateAdGroupBudgetResponse> {
    return apiClient.patch(
      `/ad-groups/${adGroupId}/budget`,
      body,
      UpdateAdGroupBudgetResponseSchema,
    );
  },
};
