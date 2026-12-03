import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { GlobalFilters } from '@/core/workspace';
import { overviewApi } from './api';

export const overviewKeys = {
  all: ['overview'] as const,
  summary: (filters: GlobalFilters) => ['overview', 'summary', filters] as const,
  timeseries: (filters: GlobalFilters, groupBy: 'none' | 'platform') =>
    ['overview', 'timeseries', filters, groupBy] as const,
};

export function useOverview(filters: GlobalFilters) {
  return useQuery({
    queryKey: overviewKeys.summary(filters),
    queryFn: ({ signal }) => overviewApi.getOverview(filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useOverviewTimeseries(filters: GlobalFilters, groupBy: 'none' | 'platform') {
  return useQuery({
    queryKey: overviewKeys.timeseries(filters, groupBy),
    queryFn: ({ signal }) => overviewApi.getTimeseries(filters, groupBy, signal),
    placeholderData: keepPreviousData,
  });
}
