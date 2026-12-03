import {
  BudgetSimulatorResponseSchema,
  CrossChannelResponseSchema,
  type BudgetSimulatorRequest,
  type BudgetSimulatorResponse,
  type CrossChannelResponse,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';
import type { GlobalFilters } from '@/core/workspace';

export const intelligenceApi = {
  getCrossChannel(
    filters: GlobalFilters,
    signal?: AbortSignal,
  ): Promise<CrossChannelResponse> {
    return apiClient.get(
      '/analytics/cross-channel',
      CrossChannelResponseSchema,
      {
        from: filters.from,
        to: filters.to,
        accountId: filters.accountId,
      },
      signal,
    );
  },

  simulateBudget(body: BudgetSimulatorRequest): Promise<BudgetSimulatorResponse> {
    return apiClient.post('/analytics/budget-simulator', body, BudgetSimulatorResponseSchema);
  },
};
