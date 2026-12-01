export interface TokenBucketOptions {
  readonly capacity: number;
  readonly refillTokensPerSecond: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Per-platform token-bucket rate limiter to avoid triggering upstream API throttling.
 */
export class TokenBucketRateLimiter {
  private readonly capacity: number;
  private readonly refillRatePerMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private tokens: number;
  private lastRefillMs: number;

  constructor(options: TokenBucketOptions) {
    this.capacity = Math.max(1, options.capacity);
    this.refillRatePerMs = Math.max(0.0001, options.refillTokensPerSecond / 1000);
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? defaultSleep;
    this.tokens = this.capacity;
    this.lastRefillMs = this.now();
  }

  private refill(): void {
    const currentMs = this.now();
    const elapsedMs = Math.max(0, currentMs - this.lastRefillMs);
    if (elapsedMs > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsedMs * this.refillRatePerMs);
      this.lastRefillMs = currentMs;
    }
  }

  async acquire(cost = 1): Promise<void> {
    this.refill();
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return;
    }

    const deficit = cost - this.tokens;
    const waitMs = Math.ceil(deficit / this.refillRatePerMs);
    await this.sleep(waitMs);
    this.refill();
    this.tokens = Math.max(0, this.tokens - cost);
  }
}
