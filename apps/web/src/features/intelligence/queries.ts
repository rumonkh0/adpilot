import type {
  AttributionModel,
  BudgetSimulatorRequest,
  SyncGa4FunnelRequest,
  SyncGscRequest,
} from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import {
  intelligenceApi,
  type FunnelFilterParams,
  type SeoFilterParams,
} from './api';

export const intelligenceKeys = {
  crossChannel: (filters: GlobalFilters) =>
    ['intelligence', 'cross-channel', filters.from, filters.to, filters.accountId] as const,
  funnelAll: ['intelligence', 'funnel'] as const,
  funnel: (params: FunnelFilterParams) => ['intelligence', 'funnel', params] as const,
  seoAll: ['intelligence', 'seo'] as const,
  seo: (params: Omit<SeoFilterParams, 'cursor'>) => ['intelligence', 'seo', params] as const,
  attribution: (filters: GlobalFilters, model: AttributionModel) =>
    [
      'intelligence',
      'attribution',
      filters.from,
      filters.to,
      filters.platform,
      filters.accountId,
      model,
    ] as const,
};

export function useCrossChannel(filters: GlobalFilters) {
  return useQuery({
    queryKey: intelligenceKeys.crossChannel(filters),
    queryFn: ({ signal }) => intelligenceApi.getCrossChannel(filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useBudgetSimulator() {
  return useMutation({
    mutationFn: (body: BudgetSimulatorRequest) => intelligenceApi.simulateBudget(body),
  });
}

export function useFunnel(params: FunnelFilterParams) {
  return useQuery({
    queryKey: intelligenceKeys.funnel(params),
    queryFn: ({ signal }) => intelligenceApi.getFunnel(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useSyncFunnelMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SyncGa4FunnelRequest) => intelligenceApi.syncFunnel(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: intelligenceKeys.funnelAll });
    },
  });
}

export function useSeoKeywords(params: Omit<SeoFilterParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: intelligenceKeys.seo(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      intelligenceApi.getSeoKeywords({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useSyncSeoMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SyncGscRequest) => intelligenceApi.syncSeo(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: intelligenceKeys.seoAll });
    },
  });
}

export function useAttribution(filters: GlobalFilters, model: AttributionModel) {
  return useQuery({
    queryKey: intelligenceKeys.attribution(filters, model),
    queryFn: ({ signal }) =>
      intelligenceApi.getAttribution(
        {
          from: filters.from,
          to: filters.to,
          platform: filters.platform,
          accountId: filters.accountId,
          model,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}
