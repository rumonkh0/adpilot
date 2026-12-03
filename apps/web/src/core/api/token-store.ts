import { APP_ENV } from '../config/env';

const REFRESH_TOKEN_STORAGE_KEY = 'adpilot.refresh_token';
const DEMO_MODE_STORAGE_KEY = 'adpilot.demo_token_active';

/**
 * Internal-tool token storage:
 * - JWT accessToken is kept in memory only.
 * - Refresh token is stored in localStorage so reloads preserve admin sessions
 *   across the internal marketing workspace (explicit trade-off vs httpOnly cookie).
 * - When no JWT is present and demo token mode is active, falls back to STATIC_API_TOKEN.
 */
class TokenStore {
  private accessToken: string | null = null;

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setJwtTokens(accessToken: string, refreshToken: string): void {
    this.accessToken = accessToken;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
      window.localStorage.removeItem(DEMO_MODE_STORAGE_KEY);
    }
  }

  getRefreshToken(): string | null {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  }

  clearJwtTokens(): void {
    this.accessToken = null;
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  }

  enableDemoToken(): void {
    this.clearJwtTokens();
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(DEMO_MODE_STORAGE_KEY, '1');
    }
  }

  isDemoTokenExplicitlyActive(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }
    return window.localStorage.getItem(DEMO_MODE_STORAGE_KEY) === '1';
  }

  clearDemoTokenFlag(): void {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(DEMO_MODE_STORAGE_KEY);
    }
  }

  getEffectiveBearerToken(allowStaticFallback: boolean): {
    token: string | null;
    kind: 'jwt' | 'static' | 'none';
  } {
    if (this.accessToken) {
      return { token: this.accessToken, kind: 'jwt' };
    }
    if (allowStaticFallback && APP_ENV.staticApiToken) {
      return { token: APP_ENV.staticApiToken, kind: 'static' };
    }
    return { token: null, kind: 'none' };
  }
}

export const tokenStore = new TokenStore();
