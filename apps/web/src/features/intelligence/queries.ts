import type {
  AttributionModel,
  BudgetSimulatorRequest,
  Platform,
  SyncGa4FullRequest,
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
  type Ga4LandingPagesFilterParams,
  type Ga4OverviewFilterParams,
  type SeoFilterParams,
} from './api';

export const intelligenceKeys = {
  crossChannel: (filters: GlobalFilters) =>
    ['intelligence', 'cross-channel', filters.from, filters.to, filters.accountId] as const,
  ga4All: ['intelligence', 'ga4'] as const,
  ga4Overview: (params: Ga4OverviewFilterParams) =>
    ['intelligence', 'ga4', 'overview', params] as const,
  ga4LandingPages: (params: Omit<Ga4LandingPagesFilterParams, 'cursor'>) =>
    ['intelligence', 'ga4', 'landing-pages', params] as const,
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
  budgetForecast: (params: { yearMonth?: string; platform?: Platform; accountId?: string }) =>
    ['intelligence', 'budget-forecast', params] as const,
  productsProfitability: (from: string, to: string) =>
    ['intelligence', 'products-profitability', from, to] as const,
  cohorts: (from: string, to: string, months: number) =>
    ['intelligence', 'cohorts', from, to, months] as const,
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

export function useGa4Overview(params: Ga4OverviewFilterParams) {
  return useQuery({
    queryKey: intelligenceKeys.ga4Overview(params),
    queryFn: ({ signal }) => intelligenceApi.getGa4Overview(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useGa4LandingPages(params: Omit<Ga4LandingPagesFilterParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: intelligenceKeys.ga4LandingPages(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      intelligenceApi.getGa4LandingPages({ ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useSyncGa4FullMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SyncGa4FullRequest) => intelligenceApi.syncGa4Full(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: intelligenceKeys.ga4All }),
        queryClient.invalidateQueries({ queryKey: intelligenceKeys.funnelAll }),
      ]);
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

export function useBudgetForecast(params: {
  yearMonth?: string;
  platform?: Platform;
  accountId?: string;
}) {
  return useQuery({
    queryKey: intelligenceKeys.budgetForecast(params),
    queryFn: ({ signal }) => intelligenceApi.getBudgetForecast(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function useProductsProfitability(from: string, to: string, limit = 50) {
  return useQuery({
    queryKey: intelligenceKeys.productsProfitability(from, to),
    queryFn: ({ signal }) => intelligenceApi.getProductsProfitability({ from, to, limit }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCohorts(from: string, to: string, months = 12) {
  return useQuery({
    queryKey: intelligenceKeys.cohorts(from, to, months),
    queryFn: ({ signal }) => intelligenceApi.getCohorts({ from, to, months }, signal),
    placeholderData: keepPreviousData,
  });
}
