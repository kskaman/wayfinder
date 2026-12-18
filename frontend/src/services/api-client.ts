import { apiErrorSchema, type ErrorCode } from '@wayfinder/shared';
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

const unreachable = () =>
  new ApiRequestError('NETWORK_ERROR', 'Cannot reach the server. Check that it is running.');

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw unreachable();
  }
  if (response.ok) return response;

  // A failure without our error format came from the proxy, not the API.
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unreachable();
  throw new ApiRequestError(parsed.data.error.code, parsed.data.error.message);
}

export const apiClient = {
  async get<T extends z.ZodType>(path: string, schema: T): Promise<z.infer<T>> {
    return schema.parse(await (await send('GET', path)).json());
  },
  async post<T extends z.ZodType>(path: string, schema: T, body?: unknown): Promise<z.infer<T>> {
    return schema.parse(await (await send('POST', path, body)).json());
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
