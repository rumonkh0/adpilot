import type { BreakdownQueryType, Platform } from '@adpilot/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { channelsApi, platformAssetsApi, type CampaignsQueryInput } from './api';

export const channelKeys = {
  overview: (platform: Platform, filters: GlobalFilters) =>
    ['channels', platform, 'overview', filters] as const,
  timeseries: (platform: Platform, filters: GlobalFilters) =>
    ['channels', platform, 'timeseries', filters] as const,
  campaigns: (
    platform: Platform,
    filters: GlobalFilters,
    params: Omit<CampaignsQueryInput, 'cursor'>,
  ) => ['channels', platform, 'campaigns', filters, params] as const,
  breakdown: (
    platform: Platform,
    filters: GlobalFilters,
    type: BreakdownQueryType,
    metric: string,
  ) => ['channels', platform, 'breakdown', filters, type, metric] as const,
  searchTerms: (
    platform: Platform,
    filters: GlobalFilters,
    wasteOnly: boolean,
    q?: string,
  ) => ['channels', platform, 'search-terms', filters, wasteOnly, q] as const,
  qualityScore: (platform: Platform, filters: GlobalFilters) =>
    ['channels', platform, 'quality-score', filters] as const,
  auctionInsights: (platform: Platform, filters: GlobalFilters) =>
    ['channels', platform, 'auction-insights', filters] as const,
  creatives: (platform: Platform, filters: GlobalFilters, type?: string) =>
    ['channels', platform, 'creatives', filters, type] as const,
  creativeFatigue: (platform: Platform, filters: GlobalFilters, minSeverity?: string) =>
    ['channels', platform, 'creative-fatigue', filters, minSeverity] as const,
  assetsPrefix: (accountId?: string) => ['channels', 'assets', accountId] as const,
};

export function useChannelOverview(platform: Platform, filters: GlobalFilters) {
  return useQuery({
    queryKey: channelKeys.overview(platform, filters),
    queryFn: ({ signal }) => channelsApi.getOverview(platform, filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useChannelTimeseries(platform: Platform, filters: GlobalFilters) {
  return useQuery({
    queryKey: channelKeys.timeseries(platform, filters),
    queryFn: ({ signal }) => channelsApi.getTimeseries(platform, filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useChannelCampaigns(
  platform: Platform,
  filters: GlobalFilters,
  params: Omit<CampaignsQueryInput, 'cursor'>,
  enabled = true,
) {
  return useInfiniteQuery({
    enabled,
    queryKey: channelKeys.campaigns(platform, filters, params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      channelsApi.getCampaigns(platform, filters, { ...params, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useChannelBreakdown(
  platform: Platform,
  filters: GlobalFilters,
  type: BreakdownQueryType,
  metric: 'costMicros' | 'clicks' | 'conversions' | 'roas',
) {
  return useQuery({
    queryKey: channelKeys.breakdown(platform, filters, type, metric),
    queryFn: ({ signal }) => channelsApi.getBreakdown(platform, filters, type, metric, signal),
    placeholderData: keepPreviousData,
  });
}

export function useSearchTerms(
  platform: Platform,
  filters: GlobalFilters,
  wasteOnly: boolean,
  q?: string,
) {
  return useInfiniteQuery({
    queryKey: channelKeys.searchTerms(platform, filters, wasteOnly, q),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      channelsApi.getSearchTerms(platform, filters, { wasteOnly, q, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useQualityScore(platform: Platform, filters: GlobalFilters) {
  return useQuery({
    queryKey: channelKeys.qualityScore(platform, filters),
    queryFn: ({ signal }) => channelsApi.getQualityScore(platform, filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useAuctionInsights(platform: Platform, filters: GlobalFilters) {
  return useQuery({
    queryKey: channelKeys.auctionInsights(platform, filters),
    queryFn: ({ signal }) => channelsApi.getAuctionInsights(platform, filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCreatives(platform: Platform, filters: GlobalFilters, type?: string) {
  return useInfiniteQuery({
    queryKey: channelKeys.creatives(platform, filters, type),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      channelsApi.getCreatives(platform, filters, { type, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCreativeFatigue(
  platform: Platform,
  filters: GlobalFilters,
  minSeverity?: 'INFO' | 'WARNING' | 'CRITICAL',
) {
  return useQuery({
    queryKey: channelKeys.creativeFatigue(platform, filters, minSeverity),
    queryFn: ({ signal }) => channelsApi.getCreativeFatigue(platform, filters, minSeverity, signal),
    placeholderData: keepPreviousData,
  });
}

export function usePlatformAudiences(accountId?: string) {
  return useQuery({
    queryKey: [...channelKeys.assetsPrefix(accountId), 'audiences'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getAudiences(accountId!, false, signal),
    enabled: Boolean(accountId),
  });
}

export function usePlatformTrackers(accountId?: string) {
  return useQuery({
    queryKey: [...channelKeys.assetsPrefix(accountId), 'trackers'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getTrackers(accountId!, false, signal),
    enabled: Boolean(accountId),
  });
}

export function usePlatformExtensions(accountId?: string) {
  return useQuery({
    queryKey: [...channelKeys.assetsPrefix(accountId), 'extensions'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getExtensions(accountId!, signal),
    enabled: Boolean(accountId),
  });
}

export function usePlatformLeads(enabled: boolean) {
  return useQuery({
    queryKey: ['channels', 'assets', 'leads'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getExtensionLeads(signal),
    enabled,
  });
}

export function usePlatformCatalogs(accountId?: string) {
  return useQuery({
    queryKey: [...channelKeys.assetsPrefix(accountId), 'catalogs'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getCatalogs(accountId!, false, signal),
    enabled: Boolean(accountId),
  });
}

export function usePlatformExperiments(accountId?: string) {
  return useQuery({
    queryKey: [...channelKeys.assetsPrefix(accountId), 'experiments'] as const,
    queryFn: ({ signal }) => platformAssetsApi.getExperiments(accountId!, signal),
    enabled: Boolean(accountId),
  });
}

export function useSyncPlatformAssetsMutation(accountId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!accountId) return;
      await Promise.all([
        platformAssetsApi.getAudiences(accountId, true),
        platformAssetsApi.getTrackers(accountId, true),
        platformAssetsApi.getCatalogs(accountId, true),
      ]);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: channelKeys.assetsPrefix(accountId) });
    },
  });
}
