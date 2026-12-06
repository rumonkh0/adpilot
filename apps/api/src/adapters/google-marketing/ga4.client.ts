import {
  DbMode,
  decimalStringToMicros,
  FunnelStepInputRow,
  FunnelStepName,
  Ga4LandingPageInputRow,
  Ga4TrafficInputRow,
} from '@adpilot/shared';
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
import { MarketingCheckResult } from './marketing-sources';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_DATA_API_BASE = 'https://analyticsdata.googleapis.com/v1beta';
const GA4_READONLY_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const GA4_PAGE_SIZE = 10_000;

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
  readonly rowCount?: number;
  readonly metadata?: {
    readonly currencyCode?: string;
  };
  readonly rows?: Array<{
    readonly dimensionValues?: Array<{ readonly value?: string }>;
    readonly metricValues?: Array<{ readonly value?: string }>;
  }>;
}

function funnelReport(from: string, to: string) {
  return {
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
  };
}

function trafficReport(from: string, to: string) {
  return {
    dateRanges: [{ startDate: from, endDate: to }],
    dimensions: [
      { name: 'date' },
      { name: 'sessionSource' },
      { name: 'sessionMedium' },
      { name: 'sessionCampaignName' },
      { name: 'sessionDefaultChannelGroup' },
      { name: 'deviceCategory' },
    ],
    metrics: [
      { name: 'sessions' },
      { name: 'totalUsers' },
      { name: 'newUsers' },
      { name: 'engagedSessions' },
      { name: 'bounceRate' },
      { name: 'averageSessionDuration' },
      { name: 'eventCount' },
      { name: 'keyEvents' },
      { name: 'purchaseRevenue' },
    ],
  };
}

function landingPageReport(from: string, to: string) {
  return {
    dateRanges: [{ startDate: from, endDate: to }],
    dimensions: [
      { name: 'date' },
      { name: 'landingPagePlusQueryString' },
      { name: 'sessionSourceMedium' },
      { name: 'deviceCategory' },
    ],
    metrics: [
      { name: 'sessions' },
      { name: 'totalUsers' },
      { name: 'engagedSessions' },
      { name: 'bounceRate' },
      { name: 'averageSessionDuration' },
      { name: 'keyEvents' },
      { name: 'purchaseRevenue' },
    ],
  };
}

function formatGa4Date(raw: string): string {
  const clean = raw.trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return clean;
}

function parseGa4Int(raw?: string): number {
  const n = Number.parseInt(raw ?? '0', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseGa4Float(raw?: string): number {
  const n = Number.parseFloat(raw ?? '0');
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseGa4MicrosString(raw?: string): string {
  if (!raw) return '0';
  try {
    const micros = decimalStringToMicros(raw);
    return micros >= 0n ? micros.toString() : '0';
  } catch {
    const n = Number.parseFloat(raw);
    if (!Number.isFinite(n) || n <= 0) return '0';
    return decimalStringToMicros(n.toFixed(6)).toString();
  }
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
      options.rateLimiter ?? new TokenBucketRateLimiter({ capacity: 10, refillTokensPerSecond: 5 });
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
        `GA4 OAuth2 token refresh failed (HTTP ${response.status}). Ensure scope ${GA4_READONLY_SCOPE} is granted.`,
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

  private async runReport(
    cleanPropertyId: string,
    payload: Record<string, unknown>,
  ): Promise<Ga4RunReportResponse> {
    const url = `${GA4_DATA_API_BASE}/properties/${cleanPropertyId}:runReport`;
    const startMs = Date.now();
    let lastStatus: number | null = null;
    let retries = 0;

    try {
      const { result, retryCount } = await withRetry(async (attempt) => {
        retries = attempt - 1;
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

      return result;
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

  private async *reportPages(
    propertyId: string,
    payload: Record<string, unknown> & { dimensions: Array<{ name: string }> },
    maxPages: number,
  ): AsyncGenerator<Ga4RunReportResponse> {
    let offset = 0;
    for (let page = 0; page < maxPages; page += 1) {
      const result = await this.runReport(propertyId, {
        ...payload,
        limit: String(GA4_PAGE_SIZE),
        offset: String(offset),
        orderBys: payload.dimensions.map(({ name }) => ({ dimension: { dimensionName: name } })),
      });
      const rows = result.rows?.length ?? 0;
      yield result;
      offset += rows;
      if (result.rowCount !== undefined ? offset >= result.rowCount : rows < GA4_PAGE_SIZE) {
        return;
      }
      if (rows === 0) {
        throw new TransientError(
          'GA4 returned an empty page before reaching the reported rowCount.',
        );
      }
    }
    throw new PlatformValidationError('GA4 report is incomplete. Retry with a smaller date range.');
  }

  async checkConnection(propertyIdOverride?: string): Promise<MarketingCheckResult> {
    const cleanProp = (propertyIdOverride ?? this.credentials.propertyId).replace(
      /^properties\//,
      '',
    );
    try {
      for (const report of [trafficReport, landingPageReport, funnelReport]) {
        await this.runReport(cleanProp, { ...report('yesterday', 'yesterday'), limit: '1' });
      }

      return {
        ok: true,
        status: 'HEALTHY',
        externalPropertyId: cleanProp,
        grantedScopes: [GA4_READONLY_SCOPE],
        tokenExpiresAt:
          this.tokenExpiresAtMs > 0 ? new Date(this.tokenExpiresAtMs).toISOString() : null,
        lastError: null,
        whatToFix: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuth = err instanceof AuthError;
      const whatToFix: string[] = [];
      if (isAuth) {
        whatToFix.push(`Regenerate the OAuth2 refresh token with scope ${GA4_READONLY_SCOPE}.`);
      } else if (err instanceof PermissionError) {
        whatToFix.push(
          `Grant Viewer access on GA4 Property ${cleanProp} to the Google OAuth user.`,
        );
      } else {
        whatToFix.push(`Verify GA4 Property ID (${cleanProp}) and OAuth client credentials.`);
      }

      return {
        ok: false,
        status: isAuth ? 'EXPIRED' : 'FAILED',
        externalPropertyId: cleanProp,
        grantedScopes: [],
        tokenExpiresAt: null,
        lastError: msg,
        whatToFix,
      };
    }
  }

  /**
   * Fetches official GA4 e-commerce funnel events via Data API v1beta `properties/{id}:runReport`.
   */
  async fetchFunnelSteps(
    from: string,
    to: string,
    propertyIdOverride?: string,
  ): Promise<FunnelStepInputRow[]> {
    const cleanProp = (propertyIdOverride ?? this.credentials.propertyId).replace(
      /^properties\//,
      '',
    );
    const pages = this.reportPages(cleanProp, funnelReport(from, to), 10);

    const merged = new Map<string, FunnelStepInputRow>();
    for await (const result of pages) {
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
        const count = parseGa4Int(row.metricValues?.[0]?.value);

        const key = `${date}|${step}|${source}|${device}|${landingPage}`;
        const existing = merged.get(key);
        if (existing) {
          merged.set(key, { ...existing, count: existing.count + count });
        } else {
          merged.set(key, { date, step, source, device, landingPage, count });
        }
      }
    }

    return Array.from(merged.values());
  }

  /**
   * Fetches full daily GA4 traffic acquisition & engagement metrics with automatic pagination.
   */
  async fetchTrafficAcquisition(
    from: string,
    to: string,
    propertyIdOverride?: string,
    maxPages = 10,
  ): Promise<Ga4TrafficInputRow[]> {
    const cleanProp = (propertyIdOverride ?? this.credentials.propertyId).replace(
      /^properties\//,
      '',
    );
    const merged = new Map<string, Ga4TrafficInputRow>();

    const pages = this.reportPages(cleanProp, trafficReport(from, to), maxPages);

    for await (const result of pages) {
      const currency = (result.metadata?.currencyCode ?? 'USD').toUpperCase().slice(0, 3);
      const rows = result.rows ?? [];

      for (const row of rows) {
        const dims = row.dimensionValues ?? [];
        const mets = row.metricValues ?? [];
        const rawDate = dims[0]?.value ?? '';
        if (!rawDate) continue;

        const date = formatGa4Date(rawDate);
        const sessionSource = (dims[1]?.value ?? '(direct)').slice(0, 200);
        const sessionMedium = (dims[2]?.value ?? '(none)').slice(0, 200);
        const sessionCampaignName = (dims[3]?.value ?? '(not set)').slice(0, 300);
        const defaultChannelGroup = (dims[4]?.value ?? 'Unassigned').slice(0, 120);
        const deviceCategory = (dims[5]?.value ?? 'desktop').toLowerCase().slice(0, 60);

        const bounceRate = Math.min(
          1,
          Math.max(0, Number(parseGa4Float(mets[4]?.value).toFixed(4))),
        );
        const avgSessionDurationSec = Number(parseGa4Float(mets[5]?.value).toFixed(2));
        const conversions = Number(parseGa4Float(mets[7]?.value).toFixed(4));

        const key = `${cleanProp}|${date}|${sessionSource}|${sessionMedium}|${sessionCampaignName}|${deviceCategory}`;
        merged.set(key, {
          propertyId: cleanProp,
          date,
          sessionSource,
          sessionMedium,
          sessionCampaignName,
          defaultChannelGroup,
          deviceCategory,
          sessions: parseGa4Int(mets[0]?.value),
          totalUsers: parseGa4Int(mets[1]?.value),
          newUsers: parseGa4Int(mets[2]?.value),
          engagedSessions: parseGa4Int(mets[3]?.value),
          bounceRate,
          avgSessionDurationSec,
          eventCount: parseGa4Int(mets[6]?.value),
          conversions,
          purchaseRevenueMicros: parseGa4MicrosString(mets[8]?.value),
          currency,
        });
      }
    }

    return Array.from(merged.values());
  }

  /**
   * Fetches daily GA4 landing page performance with automatic pagination.
   */
  async fetchLandingPages(
    from: string,
    to: string,
    propertyIdOverride?: string,
    maxPages = 10,
  ): Promise<Ga4LandingPageInputRow[]> {
    const cleanProp = (propertyIdOverride ?? this.credentials.propertyId).replace(
      /^properties\//,
      '',
    );
    const merged = new Map<string, Ga4LandingPageInputRow>();

    const pages = this.reportPages(cleanProp, landingPageReport(from, to), maxPages);

    for await (const result of pages) {
      const currency = (result.metadata?.currencyCode ?? 'USD').toUpperCase().slice(0, 3);
      const rows = result.rows ?? [];

      for (const row of rows) {
        const dims = row.dimensionValues ?? [];
        const mets = row.metricValues ?? [];
        const rawDate = dims[0]?.value ?? '';
        if (!rawDate) continue;

        const date = formatGa4Date(rawDate);
        const landingPage = (dims[1]?.value ?? '/').slice(0, 500);
        const sessionSourceMedium = (dims[2]?.value ?? '(direct) / (none)').slice(0, 250);
        const deviceCategory = (dims[3]?.value ?? 'desktop').toLowerCase().slice(0, 60);

        const bounceRate = Math.min(
          1,
          Math.max(0, Number(parseGa4Float(mets[3]?.value).toFixed(4))),
        );
        const avgSessionDurationSec = Number(parseGa4Float(mets[4]?.value).toFixed(2));
        const conversions = Number(parseGa4Float(mets[5]?.value).toFixed(4));

        const key = `${cleanProp}|${date}|${landingPage}|${sessionSourceMedium}|${deviceCategory}`;
        merged.set(key, {
          propertyId: cleanProp,
          date,
          landingPage,
          sessionSourceMedium,
          deviceCategory,
          sessions: parseGa4Int(mets[0]?.value),
          totalUsers: parseGa4Int(mets[1]?.value),
          engagedSessions: parseGa4Int(mets[2]?.value),
          bounceRate,
          avgSessionDurationSec,
          conversions,
          purchaseRevenueMicros: parseGa4MicrosString(mets[6]?.value),
          currency,
        });
      }
    }

    return Array.from(merged.values());
  }
}
