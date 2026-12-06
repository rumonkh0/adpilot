import type {
  ActivateCampaignRequest,
  AdPerformanceEntityParams,
  AddNegativeKeywordsRequest,
  Platform,
  UpdateAdGroupBudgetRequest,
  UpdateCampaignBiddingRequest,
  UpdateCampaignBudgetRequest,
  UpdateEntityStatusRequest,
} from '@adpilot/shared';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { campaignsApi } from './api';

export const campaignKeys = {
  all: ['campaigns'] as const,
  detail: (id: string) => ['campaigns', 'detail', id] as const,
  timeseries: (id: string, filters: GlobalFilters) =>
    ['campaigns', 'timeseries', id, filters] as const,
  metrics: (id: string, platform: Platform | undefined, filters: GlobalFilters) =>
    ['campaigns', 'metrics', id, platform, filters.from, filters.to] as const,
  adGroupMetrics: (id: string, platform: Platform | undefined, filters: GlobalFilters) =>
    ['campaigns', 'ad-group-metrics', id, platform, filters.from, filters.to] as const,
};

export function useAdPerformance(entity: AdPerformanceEntityParams, filters: GlobalFilters) {
  return useQuery({
    queryKey: ['campaigns', 'ad-performance', entity, filters.from, filters.to, filters.compareTo],
    queryFn: ({ signal }) => campaignsApi.getAdPerformance(entity, filters, signal),
  });
}

export function useAdsInGroup(groupId: string, filters: GlobalFilters) {
  return useInfiniteQuery({
    queryKey: ['campaigns', 'ads-in-group', groupId, filters.from, filters.to],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => campaignsApi.getAdsInGroup(groupId, filters, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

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

export function useCampaignMetrics(
  campaignId: string,
  platform: Platform | undefined,
  filters: GlobalFilters,
) {
  return useQuery({
    queryKey: campaignKeys.metrics(campaignId, platform, filters),
    queryFn: async ({ signal }) => {
      const res = await campaignsApi.getCampaignRows(platform!, filters, signal);
      return res.data.find((row) => row.id === campaignId) ?? null;
    },
    enabled: Boolean(campaignId && platform),
    placeholderData: keepPreviousData,
  });
}

export function useCampaignAdGroupMetrics(
  campaignId: string,
  platform: Platform | undefined,
  filters: GlobalFilters,
) {
  return useQuery({
    queryKey: campaignKeys.adGroupMetrics(campaignId, platform, filters),
    queryFn: ({ signal }) => campaignsApi.getAdGroupRows(campaignId, platform!, filters, signal),
    enabled: Boolean(campaignId && platform),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateAfterCampaignWrite(campaignId?: string) {
  const queryClient = useQueryClient();
  return async () => {
    if (campaignId) {
      await queryClient.invalidateQueries({ queryKey: campaignKeys.detail(campaignId) });
    }
    await queryClient.invalidateQueries({ queryKey: ['channels'] });
    await queryClient.invalidateQueries({ queryKey: ['overview'] });
  };
}

export function useActivateCampaignMutation(campaignId: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (body: ActivateCampaignRequest) =>
      campaignsApi.activateCampaign(campaignId, body),
    onSuccess: invalidate,
  });
}

export function useUpdateCampaignStatusMutation(campaignId: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (body: UpdateEntityStatusRequest) =>
      campaignsApi.updateCampaignStatus(campaignId, body),
    onSuccess: invalidate,
  });
}

export function useUpdateCampaignBudgetMutation(campaignId: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (body: UpdateCampaignBudgetRequest) =>
      campaignsApi.updateCampaignBudget(campaignId, body),
    onSuccess: invalidate,
  });
}

export function useUpdateCampaignBiddingMutation(campaignId: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (body: UpdateCampaignBiddingRequest) =>
      campaignsApi.updateCampaignBidding(campaignId, body),
    onSuccess: invalidate,
  });
}

export function useAddNegativeKeywordsMutation(campaignId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { campaignId: string; body: AddNegativeKeywordsRequest }) =>
      campaignsApi.addNegativeKeywords(input.campaignId, input.body),
    onSuccess: async (_data, vars) => {
      const targetId = campaignId ?? vars.campaignId;
      await queryClient.invalidateQueries({ queryKey: campaignKeys.detail(targetId) });
      await queryClient.invalidateQueries({ queryKey: ['channels'] });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export function useRemoveNegativeKeywordMutation(campaignId: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (negId: string) => campaignsApi.removeNegativeKeyword(campaignId, negId),
    onSuccess: invalidate,
  });
}

export function useUpdateAdGroupStatusMutation(campaignId?: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (input: { adGroupId: string; body: UpdateEntityStatusRequest }) =>
      campaignsApi.updateAdGroupStatus(input.adGroupId, input.body),
    onSuccess: invalidate,
  });
}

export function useUpdateAdGroupBudgetMutation(campaignId?: string) {
  const invalidate = useInvalidateAfterCampaignWrite(campaignId);
  return useMutation({
    mutationFn: (input: { adGroupId: string; body: UpdateAdGroupBudgetRequest }) =>
      campaignsApi.updateAdGroupBudget(input.adGroupId, input.body),
    onSuccess: invalidate,
  });
}
