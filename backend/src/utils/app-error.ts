import type { ApiError, ErrorCode } from '@wayfinder/shared';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  CONFLICT: 409,
  NO_ROUTE: 422,
  RATE_LIMITED: 429,
  MAPS_UNAVAILABLE: 503,
  AI_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

/** An expected failure whose message is safe to show to the user. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly options: { details?: ApiError['error']['details']; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.status = STATUS[code];
  }
}
