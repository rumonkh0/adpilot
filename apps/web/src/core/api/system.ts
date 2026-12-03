import {
  AccountsListResponseSchema,
  HealthResponseSchema,
  type AdAccountItem,
  type HealthResponse,
} from '@adpilot/shared';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';

export const systemKeys = {
  health: ['system', 'health'] as const,
  accounts: ['system', 'accounts'] as const,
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
