import {
  AuthMeResponseSchema,
  AuthStatusResponseSchema,
  AuthTokenResponseSchema,
  LogoutResponseSchema,
  type AuthMeResponse,
  type AuthStatusResponse,
  type AuthTokenResponse,
  type LoginRequest,
  type LogoutResponse,
  type SetupAdminRequest,
} from '@adpilot/shared';
import { apiClient } from '../api';

export const authApi = {
  getStatus(signal?: AbortSignal): Promise<AuthStatusResponse> {
    return apiClient.get('/auth/status', AuthStatusResponseSchema, undefined, signal);
  },

  setupAdmin(body: SetupAdminRequest): Promise<AuthTokenResponse> {
    return apiClient.post('/auth/setup', body, AuthTokenResponseSchema);
  },

  login(body: LoginRequest): Promise<AuthTokenResponse> {
    return apiClient.post('/auth/login', body, AuthTokenResponseSchema);
  },

  refresh(refreshToken: string): Promise<AuthTokenResponse> {
    return apiClient.post('/auth/refresh', { refreshToken }, AuthTokenResponseSchema);
  },

  me(signal?: AbortSignal): Promise<AuthMeResponse> {
    return apiClient.get('/auth/me', AuthMeResponseSchema, undefined, signal);
  },

  logout(refreshToken?: string): Promise<LogoutResponse> {
    return apiClient.post(
      '/auth/logout',
      { refreshToken, allSessions: false },
      LogoutResponseSchema,
    );
  },
};
