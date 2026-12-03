import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { campaignsApi } from './api';

export const campaignKeys = {
  detail: (id: string) => ['campaigns', 'detail', id] as const,
  timeseries: (id: string, filters: GlobalFilters) =>
    ['campaigns', 'timeseries', id, filters] as const,
};

export function useCampaignDetail(campaignId: string) {
  return useQuery({
    queryKey: campaignKeys.detail(campaignId),
    queryFn: ({ signal }) => campaignsApi.getDetail(campaignId, signal),
    enabled: Boolean(campaignId),
  });
}

export function useCampaignTimeseries(campaignId: string, filters: GlobalFilters) {
  return useQuery({
    queryKey: campaignKeys.timeseries(campaignId, filters),
    queryFn: ({ signal }) => campaignsApi.getTimeseries(campaignId, filters, signal),
    enabled: Boolean(campaignId),
    placeholderData: keepPreviousData,
  });
}
