import { AdPilotError, RateLimitError } from '../errors/adpilot.error';

export interface RetryOptions {
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly jitterRatio?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
  readonly onRetry?: (attempt: number, error: Error, delayMs: number) => void;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retries retryable AdPilotErrors with exponential backoff + jitter.
 * Honors RateLimitError.details.retryAfterMs when provided by the upstream platform.
 */
export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<{ result: T; retryCount: number }> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 250;
  const maxDelayMs = options.maxDelayMs ?? 10_000;
  const jitterRatio = options.jitterRatio ?? 0.25;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await operation(attempt);
      return { result, retryCount: attempt - 1 };
    } catch (err) {
      lastError = err;
      const isRetryable = err instanceof AdPilotError && err.retryable;
      if (!isRetryable || attempt >= maxAttempts) {
        throw err;
      }

      let delayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
      if (err instanceof RateLimitError && typeof err.details?.['retryAfterMs'] === 'number') {
        delayMs = Math.min(maxDelayMs, Math.max(0, err.details['retryAfterMs'] as number));
      }

      const jitter = delayMs * jitterRatio * random();
      const finalDelayMs = Math.round(delayMs + jitter);

      options.onRetry?.(attempt, err, finalDelayMs);
      await sleep(finalDelayMs);
    }
  }

  throw lastError;
}
