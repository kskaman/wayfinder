import { apiErrorSchema, type ApiError, type ErrorCode } from '@wayfinder/shared';
import type { z } from 'zod';

export class ApiRequestError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** An error that the API explained itself. */
export const toRequestError = ({ error }: ApiError) =>
  new ApiRequestError(error.code, error.message);

const unreachable = () =>
  new ApiRequestError('NETWORK_ERROR', 'Cannot reach the server. Check that it is running.');

async function send(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw unreachable();
  }
  if (response.ok) return response;

  // A failure without our error format came from the proxy, not the API.
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unreachable();
  throw toRequestError(parsed.data);
}

/** Reads an answer that arrives as one JSON value per line. */
async function* readLines(response: Response): AsyncGenerator<unknown> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let unread = '';
  while (true) {
    const { done, value } = await reader.read().catch(() => {
      throw unreachable();
    });
    if (done) return;
    const lines = (unread + value).split('\n');
    unread = lines.pop()!;
    for (const line of lines) yield JSON.parse(line);
  }
}

export const apiClient = {
  async get<T extends z.ZodType>(path: string, schema: T): Promise<z.infer<T>> {
    return schema.parse(await (await send('GET', path)).json());
  },
  async post<T extends z.ZodType>(path: string, schema: T, body?: unknown): Promise<z.infer<T>> {
    return schema.parse(await (await send('POST', path, body)).json());
  },
  /** Calls `onEvent` for each line, until it returns the final result. */
  async postForEvents<T extends z.ZodType, Result>(
    path: string,
    { accept, schema }: { accept: string; schema: T },
    body: unknown,
    onEvent: (event: z.infer<T>) => Result | undefined,
  ): Promise<Result> {
    for await (const line of readLines(await send('POST', path, body, { Accept: accept }))) {
      const result = onEvent(schema.parse(line));
      if (result !== undefined) return result;
    }
    // The connection was lost before the end.
    throw unreachable();
  },
  async put<T extends z.ZodType>(path: string, schema: T, body: unknown): Promise<z.infer<T>> {
    return schema.parse(await (await send('PUT', path, body)).json());
  },
  async patch<T extends z.ZodType>(path: string, schema: T, body: unknown): Promise<z.infer<T>> {
    return schema.parse(await (await send('PATCH', path, body)).json());
  },
  async delete(path: string): Promise<void> {
    await send('DELETE', path);
  },
};
