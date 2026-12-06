import { createHmac } from 'node:crypto';
import { DbMode } from '@adpilot/shared';
import { DEFAULT_META_GRAPH_VERSION } from '../../common/config/env.config';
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
  MetaAdsCredentials,
  MetaAsyncReportStatus,
  MetaInsightRowRaw,
  MetaPagingResponse,
} from './meta.types';

export interface MetaAdsClientOptions {
  readonly credentials: MetaAdsCredentials;
  readonly mode: DbMode;
  readonly apiVersion?: string;
  readonly includeAppSecretProof?: boolean;
  readonly httpClient?: PlatformHttpClient;
  readonly rateLimiter?: TokenBucketRateLimiter;
  readonly circuitBreaker?: CircuitBreaker;
  readonly apiCallLogger?: ApiCallLogWriter;
  readonly retryOptions?: RetryOptions;
  readonly pollSleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function ensureMetaActPrefix(accountId: string): string {
  const trimmed = accountId.trim();
  return trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
}

export class MetaAdsClient {
  private readonly credentials: MetaAdsCredentials;
  private readonly mode: DbMode;
  private readonly apiVersion: string;
  private readonly appSecretProof?: string;
  private readonly graphBaseUrl: string;
  private readonly graphVideoBaseUrl: string;
  private readonly httpClient: PlatformHttpClient;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly apiCallLogger?: ApiCallLogWriter;
  private readonly retryOptions?: RetryOptions;
  private readonly pollSleep: (ms: number) => Promise<void>;

  constructor(options: MetaAdsClientOptions) {
    this.credentials = options.credentials;
    if (options.includeAppSecretProof) {
      this.appSecretProof = createHmac('sha256', options.credentials.appSecret)
        .update(options.credentials.systemUserToken)
        .digest('hex');
    }
    this.mode = options.mode;
    const version =
      options.apiVersion ?? process.env['META_GRAPH_API_VERSION'] ?? DEFAULT_META_GRAPH_VERSION;
    this.apiVersion = version;
    this.graphBaseUrl = `https://graph.facebook.com/${version}`;
    this.graphVideoBaseUrl = `https://graph-video.facebook.com/${version}`;
    this.httpClient = options.httpClient ?? new FetchPlatformHttpClient();
    this.rateLimiter =
      options.rateLimiter ??
      new TokenBucketRateLimiter({ capacity: 10, refillTokensPerSecond: 5 });
    this.circuitBreaker =
      options.circuitBreaker ?? new CircuitBreaker({ platform: 'META', failureThreshold: 5 });
    this.apiCallLogger = options.apiCallLogger;
    this.retryOptions = options.retryOptions;
    this.pollSleep = options.pollSleep ?? defaultSleep;
  }

  getApiVersion(): string {
    return this.apiVersion;
  }

  getApiVersionMajor(): number {
    const match = /^v?(\d+)/i.exec(this.apiVersion.trim());
    const parsed = match?.[1] ? Number.parseInt(match[1], 10) : 22;
    return Number.isFinite(parsed) ? parsed : 22;
  }

  async fetchBinary(url: string): Promise<{ bytes: Buffer; mimeType: string }> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new PlatformValidationError(`Invalid image sourceUrl "${url}".`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new PlatformValidationError(
        `Unsupported image sourceUrl protocol "${parsed.protocol}". Expected http(s).`,
      );
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateOrLoopback =
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (isPrivateOrLoopback) {
      throw new PlatformValidationError(
        `Image sourceUrl host "${parsed.hostname}" is not allowed (private/loopback address).`,
      );
    }

    const response = await this.httpClient.request({
      method: 'GET',
      url,
      responseType: 'binary',
      timeoutMs: 30_000,
    });
    if (response.status >= 400) {
      throw new PlatformValidationError(
        `Failed to download image from sourceUrl (HTTP ${response.status}).`,
      );
    }
    const bytes = response.bodyBytes
      ? Buffer.from(response.bodyBytes)
      : Buffer.from(response.bodyText, 'binary');
    if (bytes.length === 0) {
      throw new PlatformValidationError('Downloaded image from sourceUrl is empty.');
    }
    const rawContentType = response.headers['content-type']?.split(';')[0]?.trim();
    return {
      bytes,
      mimeType: rawContentType && rawContentType.startsWith('image/') ? rawContentType : 'image/jpeg',
    };
  }

  private mapError(response: PlatformHttpResponse, isInsightsRead = false): never {
    let message = `Meta Marketing API error (HTTP ${response.status})`;
    let code = 0;
    let subcode = 0;
    let userMessage: string | undefined;
    let userTitle: string | undefined;
    let traceId: string | undefined;

    try {
      const parsed = JSON.parse(response.bodyText) as {
        error?: {
          message?: string;
          code?: number;
          error_subcode?: number;
          error_user_msg?: string;
          error_user_title?: string;
          fbtrace_id?: string;
        };
      };
      if (typeof parsed.error?.message === 'string') message = parsed.error.message;
      if (typeof parsed.error?.code === 'number') code = parsed.error.code;
      if (typeof parsed.error?.error_subcode === 'number') subcode = parsed.error.error_subcode;
      userMessage = typeof parsed.error?.error_user_msg === 'string' ? parsed.error.error_user_msg : undefined;
      userTitle = typeof parsed.error?.error_user_title === 'string' ? parsed.error.error_user_title : undefined;
      traceId = typeof parsed.error?.fbtrace_id === 'string' ? parsed.error.fbtrace_id : undefined;
    } catch {
      // Keep default message
    }

    message = [...new Set([message, userTitle, userMessage].filter(Boolean))].join(' — ');
    for (const secret of [
      this.credentials.systemUserToken,
      this.credentials.appSecret,
      this.appSecretProof,
    ]) {
      if (!secret) continue;
      message = message.replaceAll(secret, '[redacted]');
      if (traceId?.includes(secret)) traceId = undefined;
    }
    const details = {
      platform: 'META',
      metaErrorCode: code,
      metaSubcode: subcode,
      ...(traceId && /^[a-zA-Z0-9_-]{1,100}$/.test(traceId) ? { metaTraceId: traceId } : {}),
    };

    if (response.status === 401 || code === 190) {
      throw new AuthError(`Meta authentication failed (code ${code}): ${message}`);
    }

    if (response.status === 403 || code === 10 || code === 200 || code === 294) {
      throw new PermissionError(`Meta permission denied (code ${code}): ${message}`, details);
    }

    if (
      response.status === 429 ||
      code === 4 ||
      code === 17 ||
      code === 32 ||
      code === 613 ||
      code === 80004
    ) {
      const retryAfterSec = Number(response.headers['retry-after'] ?? '3');
      const retryAfterMs = Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 3000;
      throw new RateLimitError(`Meta rate limit reached (code ${code}): ${message}`, {
        ...details,
        retryAfterMs,
      });
    }

    if (response.status >= 500 || code === 1 || code === 2 || (isInsightsRead && code === 2637)) {
      throw new TransientError(`Meta upstream transient error (code ${code}): ${message}`, details);
    }

    throw new PlatformValidationError(`Meta rejected request (code ${code}): ${message}`, details);
  }

  async requestJson<T>(
    method: 'GET' | 'POST' | 'DELETE',
    pathOrUrl: string,
    params?: Record<string, string>,
    bodyObj?: Record<string, unknown>,
  ): Promise<T> {
    const baseUrl = pathOrUrl.startsWith('https://')
      ? pathOrUrl
      : `${this.graphBaseUrl}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;

    const urlObj = new URL(baseUrl);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        urlObj.searchParams.set(k, v);
      }
    }
    if (urlObj.protocol !== 'https:' || urlObj.hostname !== 'graph.facebook.com') {
      throw new PlatformValidationError('Meta returned a request URL outside graph.facebook.com.');
    }
    urlObj.searchParams.delete('access_token');
    if (this.appSecretProof) urlObj.searchParams.set('appsecret_proof', this.appSecretProof);
    const url = urlObj.toString();
    const startMs = Date.now();
    let lastStatus: number | null = null;
    let retries = 0;

    try {
      const { result, retryCount } = await withRetry(async (attempt) => {
        retries = attempt - 1;
        await this.rateLimiter.acquire();
        return this.circuitBreaker.execute(async () => {
          const response = await this.httpClient.request({
            method,
            url,
            headers: {
              authorization: `Bearer ${this.credentials.systemUserToken}`,
              ...(bodyObj ? { 'content-type': 'application/json' } : {}),
            },
            body: bodyObj ? JSON.stringify(bodyObj) : undefined,
          });
          lastStatus = response.status;

          if (response.status >= 400) {
            this.mapError(response, method === 'GET' && urlObj.pathname.endsWith('/insights'));
          }

          return response.bodyText.length > 0 ? (JSON.parse(response.bodyText) as T) : ({} as T);
        });
      }, method === 'GET' || urlObj.pathname.endsWith('/insights')
        ? this.retryOptions
        : { ...this.retryOptions, maxAttempts: 1 });

      retries = retryCount;
      await this.logCall(url, lastStatus, Date.now() - startMs, retries, null);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.logCall(url, lastStatus, Date.now() - startMs, retries, msg);
      throw err;
    }
  }

  /**
   * Sends a genuine RFC 7578 multipart/form-data payload (e.g. raw .mp4 binary uploads
   * to https://graph-video.facebook.com/{version}/{act_id}/advideos).
   */
  async requestMultipart<T>(
    path: string,
    fields: Record<string, string>,
    file: { fieldName: string; filename: string; mimeType: string; bytes: Buffer },
    useVideoHost = false,
  ): Promise<T> {
    const host = useVideoHost ? this.graphVideoBaseUrl : this.graphBaseUrl;
    const endpoint = new URL(`${host}${path.startsWith('/') ? path : `/${path}`}`);
    if (this.appSecretProof) endpoint.searchParams.set('appsecret_proof', this.appSecretProof);
    const url = endpoint.toString();
    const boundary = `----AdPilotBoundary${Date.now().toString(16)}`;
    const chunks: Buffer[] = [];

    for (const [k, v] of Object.entries(fields)) {
      chunks.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
          'utf8',
        ),
      );
    }

    const safeFilename = file.filename.replace(/"/g, '');
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName}"; filename="${safeFilename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
        'utf8',
      ),
    );
    chunks.push(file.bytes);
    chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));

    const bodyBuf = Buffer.concat(chunks);
    const startMs = Date.now();
    let lastStatus: number | null = null;
    let retries = 0;

    try {
      const { result, retryCount } = await withRetry(async (attempt) => {
        retries = attempt - 1;
        await this.rateLimiter.acquire();
        return this.circuitBreaker.execute(async () => {
          const response = await this.httpClient.request({
            method: 'POST',
            url,
            headers: {
              authorization: `Bearer ${this.credentials.systemUserToken}`,
              'content-type': `multipart/form-data; boundary=${boundary}`,
            },
            body: bodyBuf,
            timeoutMs: 60_000,
          });
          lastStatus = response.status;

          if (response.status >= 400) {
            this.mapError(response);
          }

          return response.bodyText.length > 0 ? (JSON.parse(response.bodyText) as T) : ({} as T);
        });
      }, { ...this.retryOptions, maxAttempts: 1 });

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
      platform: 'META',
      mode: this.mode,
      endpoint: sanitizeEndpointForLog(url),
      statusCode,
      latencyMs,
      retryCount,
      error,
    });
  }

  async paginateAll<T>(path: string, params?: Record<string, string>, maxPages = 200): Promise<T[]> {
    const items: T[] = [];
    let nextUrl: string | undefined = path;
    let currentParams: Record<string, string> | undefined = params;
    let page = 0;

    while (nextUrl && page < maxPages) {
      const res: MetaPagingResponse<T> = await this.requestJson<MetaPagingResponse<T>>(
        'GET',
        nextUrl,
        currentParams,
      );
      if (Array.isArray(res.data)) {
        items.push(...res.data);
      }
      nextUrl = res.paging?.next;
      currentParams = undefined;
      page += 1;
    }

    if (nextUrl) {
      throw new PlatformValidationError('Meta report exceeded its page limit. Retry with a smaller date range.');
    }
    return items;
  }

  /**
   * Meta async Insights report flow (docs/ARCHITECTURE.md §10):
   * POST /{actId}/insights -> poll /{reportRunId} with backoff -> paginate /{reportRunId}/insights.
   */
  async fetchInsightsAsync(
    accountExternalId: string,
    bodyParams: Record<string, unknown>,
    maxPolls = 15,
  ): Promise<MetaInsightRowRaw[]> {
    const actId = ensureMetaActPrefix(accountExternalId);
    const created = await this.requestJson<{ report_run_id?: string }>(
      'POST',
      `/${actId}/insights`,
      undefined,
      bodyParams,
    );

    const reportRunId = created.report_run_id;
    if (!reportRunId) {
      throw new TransientError('Meta async insights request did not return a report_run_id.');
    }

    for (let poll = 0; poll < maxPolls; poll += 1) {
      const status = await this.requestJson<MetaAsyncReportStatus>('GET', `/${reportRunId}`, {
        fields: 'async_status,async_percent_completion',
      });
      if (status.async_status === 'Job Completed' && status.async_percent_completion === 100) {
        return this.paginateAll<MetaInsightRowRaw>(`/${reportRunId}/insights`, { limit: '500' });
      }
      if (status.async_status === 'Job Failed' || status.async_status === 'Job Skipped') {
        throw new TransientError(
          `Meta async insights job ${reportRunId} ended with status ${status.async_status}.`,
        );
      }
      await this.pollSleep(Math.min(5000, 300 * Math.pow(2, poll)));
    }

    throw new TransientError(`Meta async insights job ${reportRunId} timed out after polling.`);
  }
}
