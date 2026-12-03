import type { ErrorCode } from '@adpilot/shared';

export type ClientErrorCode = ErrorCode | 'CONTRACT_MISMATCH' | 'NETWORK_ERROR' | 'UNKNOWN_ERROR';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details?: Record<string, unknown>;
  readonly requestId: string;

  constructor(params: {
    status: number;
    code: ClientErrorCode;
    message: string;
    details?: Record<string, unknown>;
    requestId: string;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
