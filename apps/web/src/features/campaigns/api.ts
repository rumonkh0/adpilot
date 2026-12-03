import { TimeseriesResponseSchema, type TimeseriesResponse } from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';
import { CampaignDetailResponseSchema, type CampaignDetailResponse } from './model';

export const campaignsApi = {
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
};
