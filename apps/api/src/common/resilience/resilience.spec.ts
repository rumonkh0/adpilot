import {
  AuthError,
  ConnectionUnavailableError,
  RateLimitError,
  TransientError,
} from '../errors/adpilot.error';
import { CircuitBreaker } from './circuit-breaker';
import { FetchPlatformHttpClient, sanitizeEndpointForLog } from './http-client';
import { TokenBucketRateLimiter } from './rate-limiter';
import { withRetry } from './retry';

describe('Resilience utilities (retry, rate limiter, circuit breaker)', () => {
  it('retries retryable errors with exponential backoff and stops on non-retryable errors', async () => {
    const delays: number[] = [];
    let attempts = 0;

    const res = await withRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new RateLimitError('Throttled', { retryAfterMs: 500 });
        }
        return 'ok';
      },
      {
        maxAttempts: 4,
        sleep: async (ms) => {
          delays.push(ms);
        },
        random: () => 0,
      },
    );

    expect(res).toEqual({ result: 'ok', retryCount: 2 });
    expect(delays).toEqual([500, 500]);

    let authAttempts = 0;
    await expect(
      withRetry(
        async () => {
          authAttempts += 1;
          throw new AuthError('Invalid token');
        },
        { maxAttempts: 3, sleep: async () => undefined },
      ),
    ).rejects.toThrow(AuthError);
    expect(authAttempts).toBe(1);
  });

  it('enforces token bucket rate limiting and sleeps when bucket is empty', async () => {
    let nowMs = 1000;
    const sleeps: number[] = [];
    const limiter = new TokenBucketRateLimiter({
      capacity: 2,
      refillTokensPerSecond: 10,
      now: () => nowMs,
      sleep: async (ms) => {
        sleeps.push(ms);
        nowMs += ms;
      },
    });

    await limiter.acquire();
    await limiter.acquire();
    expect(sleeps).toEqual([]);

    await limiter.acquire();
    expect(sleeps).toEqual([100]);
  });

  it('opens circuit breaker after N consecutive upstream failures and half-opens after timeout', async () => {
    let nowMs = 1000;
    const breaker = new CircuitBreaker({
      platform: 'GOOGLE',
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      now: () => nowMs,
    });

    await expect(
      breaker.execute(async () => {
        throw new TransientError('503');
      }),
    ).rejects.toThrow(TransientError);
    expect(breaker.getState()).toBe('CLOSED');

    await expect(
      breaker.execute(async () => {
        throw new TransientError('503');
      }),
    ).rejects.toThrow(TransientError);
    expect(breaker.getState()).toBe('OPEN');

    await expect(breaker.execute(async () => 'never')).rejects.toThrow(
      ConnectionUnavailableError,
    );

    // Advance clock past resetTimeoutMs -> HALF_OPEN -> succeeds -> CLOSED
    nowMs += 5001;
    expect(breaker.getState()).toBe('HALF_OPEN');
    const recovered = await breaker.execute(async () => 'recovered');
    expect(recovered).toBe('recovered');
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('redacts secret query parameters in logged endpoints', () => {
    const clean = sanitizeEndpointForLog(
      'https://graph.facebook.com/v21.0/act_123/insights?access_token=SECRET123&fields=spend',
    );
    expect(clean).not.toContain('SECRET123');
    expect(clean).toContain('access_token=%5BREDACTED%5D');
  });

  it('normalizes status, lowercase headers, and body text in FetchPlatformHttpClient', async () => {
    const originalFetch = globalThis.fetch;
    const mockFetch = jest.fn().mockResolvedValue({
      status: 200,
      headers: new Map<string, string>([['X-Request-Id', 'req-123']]),
      text: async () => '{"ok":true}',
    });
    globalThis.fetch = mockFetch as unknown as typeof globalThis.fetch;

    try {
      const client = new FetchPlatformHttpClient();
      const result = await client.request({
        method: 'POST',
        url: 'https://example.test/api',
        headers: { 'content-type': 'application/json' },
        body: '{"hello":"world"}',
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        status: 200,
        headers: { 'x-request-id': 'req-123' },
        bodyText: '{"ok":true}',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
