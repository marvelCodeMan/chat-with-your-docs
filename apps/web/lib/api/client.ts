import { ErrorResponse } from '@chat/shared';
import type { z } from 'zod';
import { ApiError, notifyUnauthenticated } from './errors';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type ApiInit = {
  method?: Method;
  body?: unknown;
  signal?: AbortSignal;
};

const NOT_JSON = Symbol('not-json');

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return NOT_JSON;
  }
}

function requestBody(body: unknown): { body?: BodyInit; headers: Record<string, string> } {
  if (body === undefined) return { headers: {} };
  if (body instanceof FormData) return { body, headers: {} };
  return { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } };
}

export async function apiFetch<T>(
  path: `/api/${string}`,
  schema: z.ZodType<T>,
  init: ApiInit = {},
): Promise<T> {
  const { body, headers } = requestBody(init.body);
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      headers,
      ...(body !== undefined ? { body } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'The request could not be sent');
  }

  if (res.ok) {
    const json = res.status === 204 ? undefined : await readJson(res);
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new ApiError(res.status, 'BAD_RESPONSE', 'Unexpected response shape');
    return parsed.data;
  }

  const parsedError = ErrorResponse.safeParse(await readJson(res));
  const error = parsedError.success
    ? new ApiError(res.status, parsedError.data.error.code, parsedError.data.error.message)
    : new ApiError(res.status, 'BAD_RESPONSE', `Unexpected response (status ${res.status})`);
  if (error.code === 'UNAUTHENTICATED') notifyUnauthenticated();
  throw error;
}
