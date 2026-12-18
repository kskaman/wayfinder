import type { Request } from 'express';
import type { z } from 'zod';
import { AppError } from './app-error.js';

/** Returns the parsed, typed value, so controllers never touch unchecked input. */
export function validate<T extends z.ZodType>(
  schema: T,
  req: Request,
  part: 'body' | 'params',
): z.infer<T> {
  const result = schema.safeParse(req[part]);
  if (result.success) return result.data;
  throw new AppError('VALIDATION_ERROR', 'Some of the information sent was not valid.', {
    details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  });
}
