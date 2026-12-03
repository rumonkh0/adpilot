import {
  AccountsListResponseSchema,
  AlertsResponseSchema,
  HealthResponseSchema,
  type AdAccountItem,
  type HealthResponse,
} from '@adpilot/shared';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';

export const systemKeys = {
  health: ['system', 'health'] as const,
  accounts: ['system', 'accounts'] as const,
  openAlertsBadge: ['system', 'open-alerts-badge'] as const,
};

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiClient.get('/health', HealthResponseSchema, undefined, signal);
}

export async function fetchAccounts(signal?: AbortSignal): Promise<AdAccountItem[]> {
  const res = await apiClient.get('/accounts', AccountsListResponseSchema, undefined, signal);
  return res.data;
}

export function useSystemHealth() {
  return useQuery({
    queryKey: systemKeys.health,
    queryFn: ({ signal }) => fetchHealth(signal),
    staleTime: 5 * 60_000,
  });
}

export function useAdAccounts(enabled = true) {
  return useQuery({
    queryKey: systemKeys.accounts,
    queryFn: ({ signal }) => fetchAccounts(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useOpenAlertsBadge() {
  return useQuery({
    queryKey: systemKeys.openAlertsBadge,
    queryFn: async ({ signal }) => {
      const res = await apiClient.get(
        '/alerts',
        AlertsResponseSchema,
        { status: 'OPEN', limit: 50 },
        signal,
      );
      return {
        count: res.data.length,
        hasMore: res.nextCursor !== null,
      };
    },
    staleTime: 30_000,
  });
}
