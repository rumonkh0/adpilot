import { ApiErrorResponseSchema, AuthTokenResponseSchema } from '@adpilot/shared';
import { z } from 'zod';
import { APP_ENV } from '../config/env';
import { reportDevClientError } from './dev-error-reporter';
import { ApiError } from './errors';
import { tokenStore } from './token-store';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type QueryParamValue =
  | string
  | number
  | boolean
  | undefined
  | null
  | Array<string | number | boolean>;

export interface RequestOptions<T> {
  method: HttpMethod;
  path: string;
  query?: Record<string, QueryParamValue>;
  body?: unknown;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
}

export interface ApiClient {
  request<T>(options: RequestOptions<T>): Promise<T>;
  get<T>(
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, QueryParamValue>,
    signal?: AbortSignal,
  ): Promise<T>;
  post<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  patch<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  put<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  delete<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T>;
}

function buildUrl(path: string, query?: Record<string, QueryParamValue>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = `${APP_ENV.apiBaseUrl}${normalizedPath}`;
  if (!query) {
    return base;
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, String(item));
      }
    } else {
      params.set(key, String(value));
    }
  }

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

class FetchApiClient implements ApiClient {
  private refreshPromise: Promise<boolean> | null = null;
  private allowStaticFallback = true;
  private unauthorizedHandler: (() => void) | null = null;

  setAllowStaticFallback(allow: boolean): void {
    this.allowStaticFallback = allow;
  }

  setUnauthorizedHandler(handler: (() => void) | null): void {
    this.unauthorizedHandler = handler;
  }

  private async tryRefreshJwt(): Promise<boolean> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    const refreshToken = tokenStore.getRefreshToken();
    if (!refreshToken) {
      return false;
    }

    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${APP_ENV.apiBaseUrl}/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-request-id': generateRequestId(),
          },
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
        });

        if (!res.ok) {
          tokenStore.clearJwtTokens();
          return false;
        }

        const raw: unknown = await res.json();
        const parsed = AuthTokenResponseSchema.safeParse(raw);
        if (!parsed.success) {
          tokenStore.clearJwtTokens();
          return false;
        }

        tokenStore.setJwtTokens(parsed.data.accessToken, parsed.data.refreshToken);
        return true;
      } catch {
        tokenStore.clearJwtTokens();
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  async request<T>(options: RequestOptions<T>): Promise<T> {
    const url = buildUrl(options.path, options.query);
    const requestId = generateRequestId();
    const { token, kind } = tokenStore.getEffectiveBearerToken(this.allowStaticFallback);

    const headers: Record<string, string> = {
      'x-request-id': requestId,
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
        cache: 'no-store',
      });
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const message = err instanceof Error ? err.message : 'Network request failed';
      if (!isAbort) {
        reportDevClientError({
          source: 'apiClient.network',
          message: `${options.method} ${options.path}: ${message}`,
          requestId,
        });
      }
      throw new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message,
        requestId,
      });
    }

    const responseRequestId = response.headers.get('x-request-id') ?? requestId;

    if (
      response.status === 401 &&
      !options.skipAuthRefresh &&
      kind === 'jwt' &&
      !options.path.startsWith('/auth/refresh') &&
      !options.path.startsWith('/auth/login')
    ) {
      const refreshed = await this.tryRefreshJwt();
      if (refreshed) {
        return this.request({ ...options, skipAuthRefresh: true });
      }
      this.unauthorizedHandler?.();
    } else if (response.status === 401 && !options.path.startsWith('/auth/')) {
      this.unauthorizedHandler?.();
    }

    let rawBody: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        rawBody = JSON.parse(text) as unknown;
      } catch {
        rawBody = null;
      }
    }

    if (!response.ok) {
      const parsedError = ApiErrorResponseSchema.safeParse(rawBody);
      if (parsedError.success) {
        throw new ApiError({
          status: response.status,
          code: parsedError.data.code,
          message: parsedError.data.message,
          details: parsedError.data.details,
          requestId: parsedError.data.requestId || responseRequestId,
        });
      }

      throw new ApiError({
        status: response.status,
        code: response.status === 401 ? 'AUTH_REQUIRED' : 'UNKNOWN_ERROR',
        message: `Request failed with HTTP ${response.status}`,
        requestId: responseRequestId,
      });
    }

    const validated = options.schema.safeParse(rawBody);
    if (!validated.success) {
      const issues = validated.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      console.error(`Contract mismatch on ${options.method} ${options.path}`, validated.error.issues);
      reportDevClientError({
        source: 'apiClient.contract',
        message: `CONTRACT_MISMATCH on ${options.method} ${options.path}`,
        requestId: responseRequestId,
        details: issues.slice(0, 10),
      });
      throw new ApiError({
        status: response.status,
        code: 'CONTRACT_MISMATCH',
        message: `Response for ${options.path} failed schema validation.`,
        details: { issueCount: validated.error.issues.length },
        requestId: responseRequestId,
      });
    }

    return validated.data;
  }

  get<T>(
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, QueryParamValue>,
    signal?: AbortSignal,
  ): Promise<T> {
    return this.request({ method: 'GET', path, query, schema, signal });
  }

  post<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    return this.request({ method: 'POST', path, body, schema, signal });
  }

  patch<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    return this.request({ method: 'PATCH', path, body, schema, signal });
  }

  put<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    return this.request({ method: 'PUT', path, body, schema, signal });
  }

  delete<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    return this.request({ method: 'DELETE', path, schema, signal });
  }
}

export const apiClient = new FetchApiClient();
