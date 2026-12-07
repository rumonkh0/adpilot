import { DbMode } from '@adpilot/shared';
import {
  AuthError,
  PermissionError,
  PlatformValidationError,
  RateLimitError,
  TransientError,
} from '../../common/errors/adpilot.error';
import { CircuitBreaker } from '../../common/resilience/circuit-breaker';
import {
  ApiCallLogWriter,
  FetchPlatformHttpClient,
  PlatformHttpClient,
  PlatformHttpResponse,
  sanitizeEndpointForLog,
} from '../../common/resilience/http-client';
import { TokenBucketRateLimiter } from '../../common/resilience/rate-limiter';
import { RetryOptions, withRetry } from '../../common/resilience/retry';
import {
  GoogleAdsCredentials,
  GoogleGaqlRow,
  GoogleMutateResponse,
  GoogleOAuthTokenResponse,
  GoogleSearchStreamChunk,
} from './google.types';

const DEFAULT_GOOGLE_ADS_API_VERSION = 'v26';
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface GoogleAdsClientOptions {
  readonly credentials: GoogleAdsCredentials;
  readonly mode: DbMode;
  readonly requireTestAccount?: boolean;
  readonly apiVersion?: string;
  readonly httpClient?: PlatformHttpClient;
  readonly rateLimiter?: TokenBucketRateLimiter;
  readonly circuitBreaker?: CircuitBreaker;
  readonly apiCallLogger?: ApiCallLogWriter;
  readonly retryOptions?: RetryOptions;
}

export function stripGoogleCustomerId(customerId: string): string {
  return customerId.replace(/-/g, '').trim();
}

export class GoogleAdsClient {
  private readonly credentials: GoogleAdsCredentials;
  private readonly mode: DbMode;
  private readonly baseUrl: string;
  private readonly httpClient: PlatformHttpClient;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly apiCallLogger?: ApiCallLogWriter;
  private readonly retryOptions?: RetryOptions;

  private cachedAccessToken: string | null = null;
  private tokenExpiresAtMs = 0;
  private grantedScopes: string[] = [];

  private readonly requireTestAccount: boolean;
  private readonly verifiedSandboxAccounts = new Set<string>();

  constructor(options: GoogleAdsClientOptions) {
    this.credentials = options.credentials;
    this.mode = options.mode;
    this.requireTestAccount = options.requireTestAccount === true;
    const version =
      options.apiVersion ?? process.env['GOOGLE_ADS_API_VERSION'] ?? DEFAULT_GOOGLE_ADS_API_VERSION;
    this.baseUrl = `https://googleads.googleapis.com/${version}`;
    this.httpClient = options.httpClient ?? new FetchPlatformHttpClient();
    this.rateLimiter =
      options.rateLimiter ??
      new TokenBucketRateLimiter({ capacity: 15, refillTokensPerSecond: 10 });
    this.circuitBreaker =
      options.circuitBreaker ?? new CircuitBreaker({ platform: 'GOOGLE', failureThreshold: 5 });
    this.apiCallLogger = options.apiCallLogger;
    this.retryOptions = options.retryOptions;
  }

  getGrantedScopes(): string[] {
    return [...this.grantedScopes];
  }

  getTokenExpiresAtIso(): string | null {
    return this.tokenExpiresAtMs > 0 ? new Date(this.tokenExpiresAtMs).toISOString() : null;
  }

  async ensureAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedAccessToken && Date.now() < this.tokenExpiresAtMs - 60_000) {
      return this.cachedAccessToken;
    }

    const startMs = Date.now();
    const body = new URLSearchParams({
      client_id: this.credentials.clientId,
      client_secret: this.credentials.clientSecret,
      refresh_token: this.credentials.refreshToken,
      grant_type: 'refresh_token',
    }).toString();

    const response = await this.httpClient.request({
      method: 'POST',
      url: GOOGLE_OAUTH_TOKEN_URL,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });

    await this.logCall(
      GOOGLE_OAUTH_TOKEN_URL,
      response.status,
      Date.now() - startMs,
      0,
      response.status >= 400 ? `OAuth token refresh failed (${response.status})` : null,
    );

    if (response.status >= 400) {
      throw new AuthError(
        `Google OAuth2 token refresh failed (HTTP ${response.status}). Re-authorize refresh token.`,
      );
    }

    const parsed = JSON.parse(response.bodyText) as GoogleOAuthTokenResponse;
    this.cachedAccessToken = parsed.access_token;
    this.tokenExpiresAtMs = Date.now() + (parsed.expires_in ?? 3600) * 1000;
    if (parsed.scope) {
      this.grantedScopes = parsed.scope.split(/\s+/).filter(Boolean);
    }
    return this.cachedAccessToken;
  }

  private mapError(response: PlatformHttpResponse): never {
    let errorMessage = `Google Ads API error (HTTP ${response.status})`;
    let errorStatus = '';

    try {
      const parsed = JSON.parse(response.bodyText) as {
        error?: {
          message?: string;
          status?: string;
          details?: Array<{
            errors?: Array<{
              message?: string;
              errorCode?: Record<string, string>;
            }>;
          }>;
        };
      };
      if (parsed.error?.message) errorMessage = parsed.error.message;
      if (parsed.error?.status) errorStatus = parsed.error.status;
      const firstDetail = parsed.error?.details?.flatMap((d) => d.errors ?? [])[0];
      if (firstDetail) {
        const codePair = firstDetail.errorCode
          ? Object.entries(firstDetail.errorCode)
              .map(([k, v]) => `${k}=${v}`)
              .join(',')
          : '';
        const detailText = [codePair, firstDetail.message].filter(Boolean).join(': ');
        if (detailText && !errorMessage.includes(detailText)) {
          errorMessage = `${errorMessage} [${detailText}]`;
        }
      }
    } catch {
      // Keep default message if body is non-JSON
    }

    if (response.status === 401 || errorStatus === 'UNAUTHENTICATED') {
      this.cachedAccessToken = null;
      throw new AuthError(`Google Ads authentication failed: ${errorMessage}`);
    }

    if (response.status === 403 || errorStatus === 'PERMISSION_DENIED') {
      throw new PermissionError(`Google Ads permission denied: ${errorMessage}`, {
        platform: 'GOOGLE',
        googleStatus: errorStatus,
      });
    }

    if (response.status === 429 || errorStatus === 'RESOURCE_EXHAUSTED') {
      const retryAfterSec = Number(response.headers['retry-after'] ?? '2');
      const retryAfterMs = Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 2000;
      throw new RateLimitError(`Google Ads rate limit exceeded: ${errorMessage}`, {
        platform: 'GOOGLE',
        retryAfterMs,
      });
    }

    if (response.status >= 500) {
      throw new TransientError(`Google Ads upstream error (${response.status}): ${errorMessage}`);
    }

    throw new PlatformValidationError(`Google Ads rejected request: ${errorMessage}`, {
      platform: 'GOOGLE',
      httpStatus: response.status,
      googleStatus: errorStatus,
    });
  }

  private async executeGoogleRequest<T>(
    method: 'GET' | 'POST',
    path: string,
    payload?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const startMs = Date.now();
    let lastStatus: number | null = null;
    let retries = 0;

    try {
      const { result, retryCount } = await withRetry(async (attempt) => {
        retries = attempt - 1;
        await this.rateLimiter.acquire();
        return this.circuitBreaker.execute(async () => {
          const accessToken = await this.ensureAccessToken();
          const headers: Record<string, string> = {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
          };
          if (this.credentials.developerToken) {
            headers['developer-token'] = this.credentials.developerToken;
          }
          if (this.credentials.loginCustomerId) {
            headers['login-customer-id'] = stripGoogleCustomerId(this.credentials.loginCustomerId);
          }

          const response = await this.httpClient.request({
            method,
            url,
            headers,
            body: payload !== undefined ? JSON.stringify(payload) : undefined,
          });
          lastStatus = response.status;

          if (response.status >= 400) {
            this.mapError(response);
          }

          return response.bodyText.length > 0 ? (JSON.parse(response.bodyText) as T) : ({} as T);
        });
      }, path.endsWith(':mutate') &&
        !(typeof payload === 'object' && payload !== null && 'validateOnly' in payload && payload.validateOnly === true)
        ? { ...this.retryOptions, maxAttempts: 1 }
        : this.retryOptions);

      retries = retryCount;
      await this.logCall(url, lastStatus, Date.now() - startMs, retries, null);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.logCall(url, lastStatus, Date.now() - startMs, retries, msg);
      throw err;
    }
  }

  private async logCall(
    url: string,
    statusCode: number | null,
    latencyMs: number,
    retryCount: number,
    error: string | null,
  ): Promise<void> {
    if (!this.apiCallLogger) return;
    await this.apiCallLogger({
      platform: 'GOOGLE',
      mode: this.mode,
      endpoint: sanitizeEndpointForLog(url),
      statusCode,
      latencyMs,
      retryCount,
      error,
    });
  }

  async searchStream(customerId: string, query: string): Promise<GoogleGaqlRow[]> {
    const cleanId = stripGoogleCustomerId(customerId);
    const chunks = await this.executeGoogleRequest<GoogleSearchStreamChunk[]>(
      'POST',
      `/customers/${cleanId}/googleAds:searchStream`,
      { query },
    );

    const rows: GoogleGaqlRow[] = [];
    if (Array.isArray(chunks)) {
      for (const chunk of chunks) {
        if (Array.isArray(chunk.results)) {
          rows.push(...chunk.results);
        }
      }
    }
    return rows;
  }

  async listAccessibleCustomers(): Promise<string[]> {
    const res = await this.executeGoogleRequest<{ resourceNames?: string[] }>(
      'GET',
      '/customers:listAccessibleCustomers',
    );
    return res.resourceNames ?? [];
  }

  async verifySandboxAccount(customerId: string): Promise<void> {
    if (!this.requireTestAccount || this.verifiedSandboxAccounts.has(customerId)) return;
    const rows = await this.searchStream(customerId, 'SELECT customer.test_account, customer.manager FROM customer LIMIT 1');
    if (rows[0]?.customer?.testAccount !== true || rows[0]?.customer?.manager === true) {
      throw new PermissionError('A Google Ads sandbox connection must use a test advertiser account.');
    }
    this.verifiedSandboxAccounts.add(customerId);
  }

  async mutate(
    customerId: string,
    resourcePath: string,
    operations: readonly Record<string, unknown>[],
    validateOnly = false,
  ): Promise<GoogleMutateResponse> {
    const cleanId = stripGoogleCustomerId(customerId);
    await this.verifySandboxAccount(cleanId);
    return this.executeGoogleRequest<GoogleMutateResponse>(
      'POST',
      `/customers/${cleanId}/${resourcePath}:mutate`,
      {
        operations,
        validateOnly,
      },
    );
  }

  async postCustomerAction<T>(
    customerId: string,
    actionSuffix: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    const cleanId = stripGoogleCustomerId(customerId);
    await this.verifySandboxAccount(cleanId);
    const normalizedPath = actionSuffix.startsWith('/')
      ? actionSuffix
      : `/customers/${cleanId}${actionSuffix.startsWith(':') ? actionSuffix : `/${actionSuffix}`}`;
    return this.executeGoogleRequest<T>('POST', normalizedPath, payload);
  }
}
