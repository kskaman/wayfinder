import { DrizzleQueryError } from 'drizzle-orm/errors';
import pg from 'pg';

/** Both quote the values of the failed query, such as a label or coordinates. */
const quotesValues = (error: Error) =>
  error instanceof DrizzleQueryError || error instanceof pg.DatabaseError;

/** What the logs may hold about an error: enough to find the cause, but no personal data. */
export function describeError(error: unknown): object {
  if (!(error instanceof Error)) return { type: typeof error };
  const { message, stack = '', cause } = error;
  const { code, status } = error as { code?: unknown; status?: unknown };
  return {
    type: error.constructor.name,
    message: quotesValues(error) ? undefined : message,
    code,
    status,
    // The stack begins with the message, so only the lines that name a place in the code are kept.
    at: stack
      .split('\n')
      .filter((line) => /^\s+at /.test(line))
      .map((line) => line.trim()),
    cause: cause === undefined ? undefined : describeError(cause),
  };
}
