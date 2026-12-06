import { DbMode, Platform } from '@adpilot/shared';
import { TransientError } from '../errors/adpilot.error';

export interface PlatformHttpRequest {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly body?: string | Uint8Array;
  readonly timeoutMs?: number;
  readonly responseType?: 'text' | 'binary';
}

export interface PlatformHttpResponse {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly bodyText: string;
  readonly bodyBytes?: Uint8Array;
}

export interface PlatformHttpClient {
  request(req: PlatformHttpRequest): Promise<PlatformHttpResponse>;
}

export interface ApiCallLogEntry {
  readonly platform: Platform;
  readonly mode: DbMode;
  readonly endpoint: string;
  readonly statusCode: number | null;
  readonly latencyMs: number;
  readonly retryCount: number;
  readonly error: string | null;
  readonly requestId?: string | null;
}

export type ApiCallLogWriter = (entry: ApiCallLogEntry) => Promise<void> | void;

/**
 * Strips any query-string secret tokens before persisting endpoints to api_call_log.
 */
export function sanitizeEndpointForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ['access_token', 'appsecret_proof', 'client_secret', 'refresh_token', 'token']) {
      if (parsed.searchParams.has(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return rawUrl.split('?')[0] ?? rawUrl;
  }
}

interface FetchHeadersLike {
  forEach(callbackfn: (value: string, key: string) => void): void;
}

interface FetchResponseLike {
  readonly status: number;
  readonly headers: FetchHeadersLike;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface FetchRequestInitLike {
  readonly method: PlatformHttpRequest['method'];
  readonly headers?: Record<string, string>;
  readonly body?: string | Uint8Array;
  readonly signal?: AbortSignal;
}

type FetchFn = (url: string, init: FetchRequestInitLike) => Promise<FetchResponseLike>;

export class FetchPlatformHttpClient implements PlatformHttpClient {
  async request(req: PlatformHttpRequest): Promise<PlatformHttpResponse> {
    const timeoutMs = req.timeoutMs ?? 20_000;
    try {
      const bodyPayload =
        req.body === undefined
          ? undefined
          : typeof req.body === 'string'
            ? req.body
            : new Uint8Array(req.body);
      // Avoid relying on ambient @types/node undici-types Response resolution in serverless compilers.
      const fetchFn = globalThis.fetch as unknown as FetchFn;
      const response = await fetchFn(req.url, {
        method: req.method,
        headers: req.headers,
        body: bodyPayload,
        signal: AbortSignal.timeout(timeoutMs),
      });

      const headers: Record<string, string> = {};
      response.headers.forEach((value: string, key: string) => {
        headers[key.toLowerCase()] = value;
      });
      if (req.responseType === 'binary') {
        const buf = await response.arrayBuffer();
        return {
          status: response.status,
          headers,
          bodyText: '',
          bodyBytes: new Uint8Array(buf),
        };
      }
      const bodyText = await response.text();
      return {
        status: response.status,
        headers,
        bodyText,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network request failed';
      throw new TransientError(`Upstream HTTP transport error: ${message}`);
    }
  }
}
