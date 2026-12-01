import { DbMode, FunnelStepInputRow, FunnelStepName } from '@adpilot/shared';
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

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_DATA_API_BASE = 'https://analyticsdata.googleapis.com/v1beta';

const GA4_EVENT_TO_FUNNEL_STEP: Readonly<Record<string, FunnelStepName>> = {
  session_start: 'VISIT',
  page_view: 'VISIT',
  view_item: 'VIEW_PRODUCT',
  add_to_cart: 'ADD_TO_CART',
  begin_checkout: 'CHECKOUT',
  purchase: 'PURCHASE',
};

export interface Ga4Credentials {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly propertyId: string;
}

export interface Ga4ClientOptions {
  readonly credentials: Ga4Credentials;
  readonly mode: DbMode;
  readonly httpClient?: PlatformHttpClient;
  readonly rateLimiter?: TokenBucketRateLimiter;
  readonly circuitBreaker?: CircuitBreaker;
  readonly apiCallLogger?: ApiCallLogWriter;
  readonly retryOptions?: RetryOptions;
}

interface Ga4RunReportResponse {
  readonly rows?: Array<{
    readonly dimensionValues?: Array<{ readonly value?: string }>;
    readonly metricValues?: Array<{ readonly value?: string }>;
  }>;
}

function formatGa4Date(raw: string): string {
  const clean = raw.trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return clean;
}

export class Ga4DataClient {
  private readonly credentials: Ga4Credentials;
  private readonly mode: DbMode;
  private readonly httpClient: PlatformHttpClient;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly apiCallLogger?: ApiCallLogWriter;
  private readonly retryOptions?: RetryOptions;

  private cachedAccessToken: string | null = null;
  private tokenExpiresAtMs = 0;

  constructor(options: Ga4ClientOptions) {
    this.credentials = options.credentials;
    this.mode = options.mode;
    this.httpClient = options.httpClient ?? new FetchPlatformHttpClient();
    this.rateLimiter =
      options.rateLimiter ??
      new TokenBucketRateLimiter({ capacity: 10, refillTokensPerSecond: 5 });
    this.circuitBreaker =
      options.circuitBreaker ?? new CircuitBreaker({ platform: 'GOOGLE', failureThreshold: 5 });
    this.apiCallLogger = options.apiCallLogger;
    this.retryOptions = options.retryOptions;
  }

  private async ensureAccessToken(): Promise<string> {
    if (this.cachedAccessToken && Date.now() < this.tokenExpiresAtMs - 60_000) {
      return this.cachedAccessToken;
    }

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

    if (response.status >= 400) {
      throw new AuthError(
        `GA4 OAuth2 token refresh failed (HTTP ${response.status}). Ensure scope https://www.googleapis.com/auth/analytics.readonly is granted.`,
      );
    }

    const parsed = JSON.parse(response.bodyText) as {
      access_token: string;
      expires_in?: number;
    };
    this.cachedAccessToken = parsed.access_token;
    this.tokenExpiresAtMs = Date.now() + (parsed.expires_in ?? 3600) * 1000;
    return this.cachedAccessToken;
  }

  private mapError(response: PlatformHttpResponse): never {
    let message = `GA4 Data API error (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(response.bodyText) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // Keep default message
    }

    if (response.status === 401) {
      this.cachedAccessToken = null;
      throw new AuthError(`GA4 authentication failed: ${message}`);
    }
    if (response.status === 403) {
      throw new PermissionError(`GA4 permission denied: ${message}`);
    }
    if (response.status === 429) {
      throw new RateLimitError(`GA4 Data API quota exceeded: ${message}`);
    }
    if (response.status >= 500) {
      throw new TransientError(`GA4 upstream error (${response.status}): ${message}`);
    }
    throw new PlatformValidationError(`GA4 rejected request: ${message}`);
  }

  /**
   * Fetches official GA4 e-commerce funnel events via Data API v1beta `properties/{id}:runReport`.
   */
  async fetchFunnelSteps(from: string, to: string, propertyIdOverride?: string): Promise<FunnelStepInputRow[]> {
    const cleanProp = (propertyIdOverride ?? this.credentials.propertyId).replace(/^properties\//, '');
    const url = `${GA4_DATA_API_BASE}/properties/${cleanProp}:runReport`;
    const startMs = Date.now();
    let lastStatus: number | null = null;
    let retries = 0;

    const payload = {
      dateRanges: [{ startDate: from, endDate: to }],
      dimensions: [
        { name: 'date' },
        { name: 'eventName' },
        { name: 'sessionSource' },
        { name: 'deviceCategory' },
        { name: 'landingPage' },
      ],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        filter: {
          fieldName: 'eventName',
          inListFilter: {
            values: ['session_start', 'view_item', 'add_to_cart', 'begin_checkout', 'purchase'],
          },
        },
      },
      limit: '100000',
    };

    try {
      const { result, retryCount } = await withRetry(async () => {
        await this.rateLimiter.acquire();
        return this.circuitBreaker.execute(async () => {
          const accessToken = await this.ensureAccessToken();
          const response = await this.httpClient.request({
            method: 'POST',
            url,
            headers: {
              authorization: `Bearer ${accessToken}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify(payload),
          });
          lastStatus = response.status;
          if (response.status >= 400) this.mapError(response);
          return JSON.parse(response.bodyText) as Ga4RunReportResponse;
        });
      }, this.retryOptions);

      retries = retryCount;
      await this.apiCallLogger?.({
        platform: 'GOOGLE',
        mode: this.mode,
        endpoint: sanitizeEndpointForLog(url),
        statusCode: lastStatus,
        latencyMs: Date.now() - startMs,
        retryCount: retries,
        error: null,
      });

      const merged = new Map<string, FunnelStepInputRow>();
      for (const row of result.rows ?? []) {
        const dims = row.dimensionValues ?? [];
        const rawDate = dims[0]?.value ?? '';
        const eventName = dims[1]?.value ?? '';
        const step = GA4_EVENT_TO_FUNNEL_STEP[eventName];
        if (!rawDate || !step) continue;

        const date = formatGa4Date(rawDate);
        const source = (dims[2]?.value ?? 'direct').toLowerCase().slice(0, 120);
        const device = (dims[3]?.value ?? 'desktop').toLowerCase().slice(0, 60);
        const landingPage = (dims[4]?.value ?? '/').slice(0, 300);
        const count = Math.max(0, Number.parseInt(row.metricValues?.[0]?.value ?? '0', 10) || 0);

        const key = `${date}|${step}|${source}|${device}|${landingPage}`;
        const existing = merged.get(key);
        if (existing) {
          merged.set(key, { ...existing, count: existing.count + count });
        } else {
          merged.set(key, { date, step, source, device, landingPage, count });
        }
      }

      return Array.from(merged.values());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.apiCallLogger?.({
        platform: 'GOOGLE',
        mode: this.mode,
        endpoint: sanitizeEndpointForLog(url),
        statusCode: lastStatus,
        latencyMs: Date.now() - startMs,
        retryCount: retries,
        error: msg,
      });
      throw err;
    }
  }
}
