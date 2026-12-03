import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { BudgetSimulatorRequest } from '@adpilot/shared';
import type { GlobalFilters } from '@/core/workspace';
import { intelligenceApi } from './api';

export const intelligenceKeys = {
  crossChannel: (filters: GlobalFilters) =>
    ['intelligence', 'cross-channel', filters.from, filters.to, filters.accountId] as const,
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
