import { PLAN_EVENTS_TYPE, type ApiError, type PlanEvent } from '@wayfinder/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../utils/app-error.js';

export const notFound: RequestHandler = () => {
  throw new AppError('NOT_FOUND', 'That address does not exist.');
};

/** Errors from express.json() (bad JSON, body too large) carry their own 4xx status. */
const isClientError = (error: unknown) =>
  error instanceof Error &&
  'status' in error &&
  typeof error.status === 'number' &&
  error.status >= 400 &&
  error.status < 500;

function toAppError(error: unknown) {
  if (error instanceof AppError) return error;
  if (isClientError(error)) {
    return new AppError('VALIDATION_ERROR', 'The request could not be read.');
  }
  return new AppError('INTERNAL_ERROR', 'Something went wrong on our side.');
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  const { status, code, message, options } = toAppError(error);
  if (status >= 500) req.log.error({ err: error }, 'Request failed');

  const body: ApiError = {
    error: { code, message, ...(options.details && { details: options.details }) },
    requestId: String(req.id),
  };
  if (!res.headersSent) {
    res.status(status).json(body);
  } else if (res.get('Content-Type')?.startsWith(PLAN_EVENTS_TYPE)) {
    res.end(`${JSON.stringify({ type: 'error', ...body } satisfies PlanEvent)}\n`);
  } else {
    next(error);
  }
};
