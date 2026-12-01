import { Platform } from '@adpilot/shared';
import { AdPilotError, ConnectionUnavailableError } from '../errors/adpilot.error';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  readonly platform: Platform;
  readonly failureThreshold?: number;
  readonly resetTimeoutMs?: number;
  readonly now?: () => number;
}

/**
 * Per-platform circuit breaker (docs/ARCHITECTURE.md §15).
 * Opens after N consecutive retryable/upstream failures and short-circuits until resetTimeoutMs passes.
 */
export class CircuitBreaker {
  private readonly platform: Platform;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;

  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAtMs: number | null = null;

  constructor(options: CircuitBreakerOptions) {
    this.platform = options.platform;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.now = options.now ?? (() => Date.now());
  }

  getState(): CircuitState {
    if (
      this.state === 'OPEN' &&
      this.openedAtMs !== null &&
      this.now() - this.openedAtMs >= this.resetTimeoutMs
    ) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  reset(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.getState();
    if (current === 'OPEN') {
      throw new ConnectionUnavailableError(
        `Circuit breaker is OPEN for platform ${this.platform} due to repeated upstream failures.`,
        { platform: this.platform, state: 'OPEN' },
      );
    }

    try {
      const result = await fn();
      this.consecutiveFailures = 0;
      this.state = 'CLOSED';
      this.openedAtMs = null;
      return result;
    } catch (err) {
      const countsAsUpstreamFailure =
        !(err instanceof AdPilotError) || err.retryable || err.httpStatus >= 500;

      if (countsAsUpstreamFailure) {
        this.consecutiveFailures += 1;
        if (this.consecutiveFailures >= this.failureThreshold) {
          this.state = 'OPEN';
          this.openedAtMs = this.now();
        }
      }
      throw err;
    }
  }
}
