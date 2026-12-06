import { DbMode, SeoKeywordInputRow } from '@adpilot/shared';
import { addDaysUtc, formatIsoDateUtc } from '../../common/dates/date.utils';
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
const GSC_API_BASE = 'https://searchconsole.googleapis.com/webmasters/v3';

export interface SearchConsoleCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly siteUrl: string;
}

export interface SearchConsoleClientOptions {
  readonly credentials: SearchConsoleCredentials;
  readonly mode: DbMode;
  readonly httpClient?: PlatformHttpClient;
  readonly rateLimiter?: TokenBucketRateLimiter;
  readonly circuitBreaker?: CircuitBreaker;
  readonly apiCallLogger?: ApiCallLogWriter;
  readonly retryOptions?: RetryOptions;
}

interface GscQueryResponse {
  readonly rows?: Array<{
    readonly keys?: string[];
    readonly clicks?: number;
    readonly impressions?: number;
    readonly ctr?: number;
    readonly position?: number;
  }>;
}

export class SearchConsoleClient {
  private readonly credentials: SearchConsoleCredentials;
  private readonly mode: DbMode;
  private readonly httpClient: PlatformHttpClient;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly apiCallLogger?: ApiCallLogWriter;
  private readonly retryOptions?: RetryOptions;

  private cachedAccessToken: string | null = null;
  private tokenExpiresAtMs = 0;

  constructor(options: SearchConsoleClientOptions) {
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
        `Search Console OAuth2 token refresh failed (HTTP ${response.status}). Ensure scope https://www.googleapis.com/auth/webmasters.readonly is granted.`,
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
    let message = `Search Console API error (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(response.bodyText) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // Keep default message
    }

    if (response.status === 401) {
      this.cachedAccessToken = null;
      throw new AuthError(`Search Console authentication failed: ${message}`);
    }
    if (response.status === 403) {
      throw new PermissionError(`Search Console permission denied: ${message}`);
    }
    if (response.status === 429) {
      throw new RateLimitError(`Search Console API quota exceeded: ${message}`);
    }
    if (response.status >= 500) {
      throw new TransientError(`Search Console upstream error (${response.status}): ${message}`);
    }
    throw new PlatformValidationError(`Search Console rejected request: ${message}`);
  }

  /**
   * Probes Search Console connectivity with a 1-row query for yesterday.
   */
  async checkConnection(siteUrlOverride?: string): Promise<MarketingCheckResult> {
    const targetSite = siteUrlOverride ?? this.credentials.siteUrl;
    const yesterday = addDaysUtc(formatIsoDateUtc(new Date()), -1);
    try {
      await this.querySearchAnalytics(yesterday, yesterday, targetSite, {
        maxPages: 1,
        rowLimit: 1,
        sample: true,
      });
      return {
        ok: true,
        status: 'HEALTHY',
        externalPropertyId: targetSite,
        grantedScopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
        tokenExpiresAt:
          this.tokenExpiresAtMs > 0 ? new Date(this.tokenExpiresAtMs).toISOString() : null,
        lastError: null,
        whatToFix: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuth = err instanceof AuthError;
      return {
        ok: false,
        status: isAuth ? 'EXPIRED' : 'FAILED',
        externalPropertyId: targetSite,
        grantedScopes: [],
        tokenExpiresAt: null,
        lastError: msg,
        whatToFix: [
          isAuth
            ? 'Regenerate OAuth2 refresh token with webmasters.readonly scope.'
            : `Ensure the Google user is verified owner/full user for ${targetSite} in Search Console.`,
        ],
      };
    }
  }

  /**
   * Queries official Google Search Console API v3 `searchAnalytics/query`
   * across dimensions `['date', 'query', 'page']` with automatic pagination.
   */
  async fetchSearchAnalytics(
    from: string,
    to: string,
    siteUrlOverride?: string,
    maxPages = 4,
    rowLimit = 25_000,
  ): Promise<SeoKeywordInputRow[]> {
    return this.querySearchAnalytics(from, to, siteUrlOverride ?? this.credentials.siteUrl, {
      maxPages,
      rowLimit,
    });
  }

  private async querySearchAnalytics(
    from: string,
    to: string,
    targetSite: string,
    { maxPages, rowLimit, sample = false }: { maxPages: number; rowLimit: number; sample?: boolean },
  ): Promise<SeoKeywordInputRow[]> {
    const encodedSite = encodeURIComponent(targetSite);
    const url = `${GSC_API_BASE}/sites/${encodedSite}/searchAnalytics/query`;

    const allRows: SeoKeywordInputRow[] = [];

    for (let page = 0; page < maxPages; page += 1) {
      const startRow = page * rowLimit;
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
              body: JSON.stringify({
                startDate: from,
                endDate: to,
                dimensions: ['date', 'query', 'page'],
                rowLimit,
                startRow,
                dataState: 'final',
                type: 'web',
              }),
            });
            lastStatus = response.status;
            if (response.status >= 400) this.mapError(response);
            return JSON.parse(response.bodyText) as GscQueryResponse;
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

        const batch = result.rows ?? [];
        for (const r of batch) {
          const [date, query, pageUrl] = r.keys ?? [];
          if (!date || !query || !pageUrl) continue;
          const impressions = Math.max(0, Math.round(r.impressions ?? 0));
          const clicks = Math.min(impressions, Math.max(0, Math.round(r.clicks ?? 0)));
          const position = Math.max(1, Number((r.position ?? 10).toFixed(2)));
          allRows.push({
            date,
            query: query.slice(0, 300),
            page: pageUrl.slice(0, 500),
            clicks,
            impressions,
            position,
          });
        }

        if (sample || batch.length < rowLimit) break;
        if (page === maxPages - 1) {
          throw new PlatformValidationError('Search Console exceeded its page limit. Retry with a smaller date range.');
        }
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

    return allRows;
  }
}
