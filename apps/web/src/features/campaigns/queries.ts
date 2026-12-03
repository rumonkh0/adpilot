import type {
  ActivateCampaignRequest,
  AddNegativeKeywordsRequest,
  UpdateAdGroupBudgetRequest,
  UpdateCampaignBiddingRequest,
  UpdateCampaignBudgetRequest,
  UpdateEntityStatusRequest,
} from '@adpilot/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { campaignsApi } from './api';

export const campaignKeys = {
  all: ['campaigns'] as const,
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
