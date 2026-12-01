import { ErrorCode } from '@adpilot/shared';

export interface AdPilotErrorOptions {
  readonly code: ErrorCode;
  readonly message: string;
  readonly httpStatus: number;
  readonly retryable?: boolean;
  readonly details?: Record<string, unknown>;
}

export class AdPilotError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly retryable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(options: AdPilotErrorOptions) {
    super(options.message);
    this.name = new.target.name;
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}

export class ValidationError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'VALIDATION_ERROR', message, httpStatus: 400, retryable: false, details });
  }
}

export class AuthError extends AdPilotError {
  constructor(message = 'Authentication token is missing or invalid.') {
    super({ code: 'AUTH_REQUIRED', message, httpStatus: 401, retryable: false });
  }
}

export class PermissionError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'PERMISSION_DENIED', message, httpStatus: 403, retryable: false, details });
  }
}

export class NotFoundError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'NOT_FOUND', message, httpStatus: 404, retryable: false, details });
  }
}

export class VersionConflictError extends AdPilotError {
  constructor(message = 'Entity version is stale; reload and retry.', details?: Record<string, unknown>) {
    super({ code: 'VERSION_CONFLICT', message, httpStatus: 409, retryable: false, details });
  }
}

export class InvalidStateError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'INVALID_STATE', message, httpStatus: 409, retryable: false, details });
  }
}

export class GuardrailBlockedError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'GUARDRAIL_BLOCKED', message, httpStatus: 422, retryable: false, details });
  }
}

export class PlatformValidationError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({
      code: 'PLATFORM_VALIDATION_FAILED',
      message,
      httpStatus: 422,
      retryable: false,
      details,
    });
  }
}

export class NotSupportedError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'NOT_SUPPORTED', message, httpStatus: 422, retryable: false, details });
  }
}

export class CurrencyMismatchError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'CURRENCY_MISMATCH', message, httpStatus: 422, retryable: false, details });
  }
}

export class RateLimitError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'RATE_LIMITED', message, httpStatus: 429, retryable: true, details });
  }
}

export class TransientError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'PLATFORM_ERROR', message, httpStatus: 502, retryable: true, details });
  }
}

export class ConnectionUnavailableError extends AdPilotError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: 'CONNECTION_UNAVAILABLE', message, httpStatus: 503, retryable: false, details });
  }
}
