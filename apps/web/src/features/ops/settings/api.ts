import {
  AuthMeResponseSchema,
  AuthSessionsListResponseSchema,
  ChangePasswordResponseSchema,
  GuardrailPolicyItemSchema,
  GuardrailsListResponseSchema,
  LogoutResponseSchema,
  UserProfileSchema,
  UsersListResponseSchema,
  type AuthMeResponse,
  type AuthSessionsListResponse,
  type ChangePasswordRequest,
  type ChangePasswordResponse,
  type CreateGuardrailPolicyRequest,
  type CreateUserRequest,
  type GuardrailPolicyItem,
  type GuardrailsListResponse,
  type LogoutResponse,
  type UpdateGuardrailPolicyRequest,
  type UpdateUserRequest,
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
