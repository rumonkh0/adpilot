import type { AuthMeResponse, AuthStatusResponse, LoginRequest, SetupAdminRequest } from '@adpilot/shared';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient, tokenStore } from '../api';
import { APP_ENV } from '../config/env';
import { authApi } from './auth-api';

export type AuthSessionState =
  | { status: 'loading' }
  | { status: 'needs_setup'; authStatus: AuthStatusResponse }
  | { status: 'unauthenticated'; authStatus: AuthStatusResponse | null }
  | {
      status: 'authenticated';
      mode: 'jwt' | 'demo_token';
      me: AuthMeResponse | null;
      authStatus: AuthStatusResponse | null;
    };

interface AuthContextValue {
  state: AuthSessionState;
  login: (input: LoginRequest) => Promise<void>;
  setupAdmin: (input: SetupAdminRequest) => Promise<void>;
  continueWithDemoToken: () => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [state, setState] = useState<AuthSessionState>({ status: 'loading' });

  const bootstrap = useCallback(async () => {
    setState({ status: 'loading' });
    let authStatus: AuthStatusResponse | null = null;

    try {
      authStatus = await authApi.getStatus();
      apiClient.setAllowStaticFallback(authStatus.staticApiTokenEnabled);
    } catch {
      // If the API is temporarily unreachable during boot and a static demo token
      // is configured, allow workspace routes to render their ErrorState with Retry.
      if (APP_ENV.staticApiToken) {
        apiClient.setAllowStaticFallback(true);
        setState({
          status: 'authenticated',
          mode: 'demo_token',
          me: null,
          authStatus: null,
        });
        return;
      }
      setState({ status: 'unauthenticated', authStatus: null });
      return;
    }

    const storedRefresh = tokenStore.getRefreshToken();
    if (storedRefresh) {
      try {
        const refreshed = await authApi.refresh(storedRefresh);
        tokenStore.setJwtTokens(refreshed.accessToken, refreshed.refreshToken);
        const me = await authApi.me();
        setState({ status: 'authenticated', mode: 'jwt', me, authStatus });
        return;
      } catch {
        tokenStore.clearJwtTokens();
      }
    }

    if (authStatus.staticApiTokenEnabled && APP_ENV.staticApiToken) {
      try {
        const me = await authApi.me();
        setState({ status: 'authenticated', mode: 'demo_token', me, authStatus });
        return;
      } catch {
        // Fall through to normal login/setup flow if static token was rejected
      }
    }

    if (!authStatus.initialized) {
      setState({ status: 'needs_setup', authStatus });
      return;
    }

    setState({ status: 'unauthenticated', authStatus });
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    apiClient.setUnauthorizedHandler(() => {
      tokenStore.clearJwtTokens();
      setState((prev) => ({
        status: 'unauthenticated',
        authStatus: 'authStatus' in prev ? prev.authStatus : null,
      }));
    });
    return () => {
      apiClient.setUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (input: LoginRequest) => {
    const res = await authApi.login(input);
    tokenStore.setJwtTokens(res.accessToken, res.refreshToken);
    const [me, authStatus] = await Promise.all([
      authApi.me().catch(() => null),
      authApi.getStatus().catch(() => null),
    ]);
    setState({ status: 'authenticated', mode: 'jwt', me, authStatus });
  }, []);

  const setupAdmin = useCallback(async (input: SetupAdminRequest) => {
    const res = await authApi.setupAdmin(input);
    tokenStore.setJwtTokens(res.accessToken, res.refreshToken);
    const [me, authStatus] = await Promise.all([
      authApi.me().catch(() => null),
      authApi.getStatus().catch(() => null),
    ]);
    setState({ status: 'authenticated', mode: 'jwt', me, authStatus });
  }, []);

  const continueWithDemoToken = useCallback(async () => {
    tokenStore.enableDemoToken();
    apiClient.setAllowStaticFallback(true);
    const [me, authStatus] = await Promise.all([
      authApi.me().catch(() => null),
      authApi.getStatus().catch(() => null),
    ]);
    setState({ status: 'authenticated', mode: 'demo_token', me, authStatus });
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = tokenStore.getRefreshToken() ?? undefined;
    if (refreshToken) {
      await authApi.logout(refreshToken).catch(() => undefined);
    }
    tokenStore.clearJwtTokens();
    tokenStore.clearDemoTokenFlag();
    const authStatus = await authApi.getStatus().catch(() => null);
    setState({ status: 'unauthenticated', authStatus });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login,
      setupAdmin,
      continueWithDemoToken,
      logout,
      refreshSession: bootstrap,
    }),
    [state, login, setupAdmin, continueWithDemoToken, logout, bootstrap],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
