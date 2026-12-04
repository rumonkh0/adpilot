import type {
  ChangePasswordRequest,
  CreateGuardrailPolicyRequest,
  CreateUserRequest,
  UpdateGuardrailPolicyRequest,
  UpdateUserRequest,
  UpsertBudgetPlanRequest,
  UpsertExchangeRateRequest,
  UpsertProductsCogsRequest,
} from '@adpilot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/auth';
import { auditKeys } from '../audit/queries';
import {
  accountSecurityApi,
  adminUsersApi,
  budgetsApi,
  exchangeRatesApi,
  guardrailsApi,
  productsApi,
} from './api';

export const settingsKeys = {
  all: ['ops', 'settings'] as const,
  guardrails: ['ops', 'settings', 'guardrails'] as const,
  users: ['ops', 'settings', 'users'] as const,
  me: ['ops', 'settings', 'me'] as const,
  sessions: ['ops', 'settings', 'sessions'] as const,
  products: ['ops', 'settings', 'products'] as const,
  exchangeRates: ['ops', 'settings', 'exchange-rates'] as const,
  budgets: (yearMonth?: string) => ['ops', 'settings', 'budgets', yearMonth] as const,
};

export function useGuardrailsList() {
  return useQuery({
    queryKey: settingsKeys.guardrails,
    queryFn: ({ signal }) => guardrailsApi.list(signal),
  });
}

export function useCreateGuardrailMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateGuardrailPolicyRequest) => guardrailsApi.create(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.guardrails }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}

export function useUpdateGuardrailMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; body: UpdateGuardrailPolicyRequest }) =>
      guardrailsApi.update(input.id, input.body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.guardrails }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}

export function useUsersList() {
  return useQuery({
    queryKey: settingsKeys.users,
    queryFn: ({ signal }) => adminUsersApi.list(signal),
  });
}

export function useCreateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserRequest) => adminUsersApi.create(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.users }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}

export function useUpdateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; body: UpdateUserRequest }) =>
      adminUsersApi.update(input.id, input.body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.users }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}

export function useAuthMe() {
  return useQuery({
    queryKey: settingsKeys.me,
    queryFn: ({ signal }) => accountSecurityApi.getMe(signal),
  });
}

export function useAuthSessions() {
  return useQuery({
    queryKey: settingsKeys.sessions,
    queryFn: ({ signal }) => accountSecurityApi.listSessions(signal),
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();
  const { refreshSession } = useAuth();
  return useMutation({
    mutationFn: (sessionId: string) => accountSecurityApi.revokeSession(sessionId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.sessions }),
        queryClient.invalidateQueries({ queryKey: settingsKeys.me }),
        refreshSession(),
      ]);
    },
  });
}

export function useChangePasswordMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => accountSecurityApi.changePassword(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.sessions }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}

export function useProductsList() {
  return useQuery({
    queryKey: settingsKeys.products,
    queryFn: ({ signal }) => productsApi.list(signal),
  });
}

export function useUpsertProductsCogsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertProductsCogsRequest) => productsApi.upsertCogs(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.products }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['overview'] }),
        queryClient.invalidateQueries({ queryKey: ['intelligence'] }),
      ]);
    },
  });
}

export function useExchangeRatesList() {
  return useQuery({
    queryKey: settingsKeys.exchangeRates,
    queryFn: ({ signal }) => exchangeRatesApi.list(signal),
  });
}

export function useUpsertExchangeRateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertExchangeRateRequest) => exchangeRatesApi.upsert(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: settingsKeys.exchangeRates }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['overview'] }),
        queryClient.invalidateQueries({ queryKey: ['channels'] }),
        queryClient.invalidateQueries({ queryKey: ['intelligence'] }),
      ]);
    },
  });
}

export function useBudgetsList(yearMonth?: string) {
  return useQuery({
    queryKey: settingsKeys.budgets(yearMonth),
    queryFn: ({ signal }) => budgetsApi.list(yearMonth, signal),
  });
}

export function useUpsertBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertBudgetPlanRequest) => budgetsApi.upsert(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ops', 'settings', 'budgets'] }),
        queryClient.invalidateQueries({ queryKey: ['intelligence', 'budget-forecast'] }),
        queryClient.invalidateQueries({ queryKey: auditKeys.all }),
      ]);
    },
  });
}
