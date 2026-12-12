import { vi } from 'vitest';

type Responder = (init: RequestInit) => Response | Promise<Response>;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function apiError(status: number, code: string, message = 'x'): Response {
  return json(status, { error: { code, message } });
}

export const never = (): Promise<Response> => new Promise(() => undefined);

export function mockFetch(routes: Record<string, Responder>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${String(input)}`;
    const responder = routes[key];
    if (!responder) return apiError(500, 'INTERNAL', `unmocked ${key}`);
    return responder(init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const ME = { id: '5f0c6a8e-3c1b-4d7a-9a51-2f8e4b6c1d00', email: 'a@x.com' };
