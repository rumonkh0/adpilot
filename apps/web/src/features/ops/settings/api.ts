import {
  AuthMeResponseSchema,
  AuthSessionsListResponseSchema,
  BudgetPlanItemSchema,
  BudgetsListResponseSchema,
  ChangePasswordResponseSchema,
  ExchangeRateItemSchema,
  ExchangeRatesListResponseSchema,
  GuardrailPolicyItemSchema,
  GuardrailsListResponseSchema,
  LogoutResponseSchema,
  ProductsListResponseSchema,
  UpsertProductsCogsResponseSchema,
  UserProfileSchema,
  UsersListResponseSchema,
  type AuthMeResponse,
  type AuthSessionsListResponse,
  type BudgetPlanItem,
  type BudgetsListResponse,
  type ChangePasswordRequest,
  type ChangePasswordResponse,
  type CreateGuardrailPolicyRequest,
  type CreateUserRequest,
  type ExchangeRateItem,
  type ExchangeRatesListResponse,
  type GuardrailPolicyItem,
  type GuardrailsListResponse,
  type LogoutResponse,
  type ProductsListResponse,
  type UpdateGuardrailPolicyRequest,
  type UpdateUserRequest,
  type UpsertBudgetPlanRequest,
  type UpsertExchangeRateRequest,
  type UpsertProductsCogsRequest,
  type UpsertProductsCogsResponse,
  type UserProfile,
  type UsersListResponse,
} from '@adpilot/shared';
import { apiClient } from '@/core/api';

export const guardrailsApi = {
  list: (signal?: AbortSignal): Promise<GuardrailsListResponse> =>
    apiClient.get('/guardrails', GuardrailsListResponseSchema, undefined, signal),

  create: (body: CreateGuardrailPolicyRequest): Promise<GuardrailPolicyItem> =>
    apiClient.post('/guardrails', body, GuardrailPolicyItemSchema),

  update: (id: string, body: UpdateGuardrailPolicyRequest): Promise<GuardrailPolicyItem> =>
    apiClient.put(`/guardrails/${id}`, body, GuardrailPolicyItemSchema),
};

export const adminUsersApi = {
  list: (signal?: AbortSignal): Promise<UsersListResponse> =>
    apiClient.get('/auth/users', UsersListResponseSchema, undefined, signal),

  create: (body: CreateUserRequest): Promise<UserProfile> =>
    apiClient.post('/auth/users', body, UserProfileSchema),

  update: (id: string, body: UpdateUserRequest): Promise<UserProfile> =>
    apiClient.patch(`/auth/users/${id}`, body, UserProfileSchema),
};

export const accountSecurityApi = {
  getMe: (signal?: AbortSignal): Promise<AuthMeResponse> =>
    apiClient.get('/auth/me', AuthMeResponseSchema, undefined, signal),

  listSessions: (signal?: AbortSignal): Promise<AuthSessionsListResponse> =>
    apiClient.get('/auth/sessions', AuthSessionsListResponseSchema, undefined, signal),

  revokeSession: (sessionId: string): Promise<LogoutResponse> =>
    apiClient.delete(`/auth/sessions/${sessionId}`, LogoutResponseSchema),

  changePassword: (body: ChangePasswordRequest): Promise<ChangePasswordResponse> =>
    apiClient.post('/auth/change-password', body, ChangePasswordResponseSchema),
};

export const productsApi = {
  list: (signal?: AbortSignal): Promise<ProductsListResponse> =>
    apiClient.get('/products', ProductsListResponseSchema, undefined, signal),

  upsertCogs: (body: UpsertProductsCogsRequest): Promise<UpsertProductsCogsResponse> =>
    apiClient.put('/products/cogs', body, UpsertProductsCogsResponseSchema),
};

export const exchangeRatesApi = {
  list: (signal?: AbortSignal): Promise<ExchangeRatesListResponse> =>
    apiClient.get('/settings/exchange-rates', ExchangeRatesListResponseSchema, undefined, signal),

  upsert: (body: UpsertExchangeRateRequest): Promise<ExchangeRateItem> =>
    apiClient.put('/settings/exchange-rates', body, ExchangeRateItemSchema),
};

export const budgetsApi = {
  list: (yearMonth?: string, signal?: AbortSignal): Promise<BudgetsListResponse> =>
    apiClient.get(
      '/settings/budgets',
      BudgetsListResponseSchema,
      yearMonth ? { yearMonth } : undefined,
      signal,
    ),

  upsert: (body: UpsertBudgetPlanRequest): Promise<BudgetPlanItem> =>
    apiClient.put('/settings/budgets', body, BudgetPlanItemSchema),
};
