import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { apiError, json, mockFetch } from '@/test/fetchMock';
import { apiFetch } from './client';
import { ApiError, setUnauthenticatedHandler } from './errors';

const Thing = z.object({ id: z.string(), name: z.string() });

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected an ApiError');
}

afterEach(() => {
  setUnauthenticatedHandler(null);
});

describe('apiFetch', () => {
  it('returns the parsed body when it matches the schema', async () => {
    mockFetch({ 'GET /api/thing': () => json(200, { id: '1', name: 'a', extra: true }) });
    expect(await apiFetch('/api/thing', Thing)).toEqual({ id: '1', name: 'a' });
  });

  it('turns a body missing a required field into BAD_RESPONSE', async () => {
    mockFetch({ 'GET /api/thing': () => json(200, { id: '1' }) });
    const error = await caught(apiFetch('/api/thing', Thing));
    expect(error).toMatchObject({ code: 'BAD_RESPONSE', status: 200 });
  });

  it('maps an error body to its status and code', async () => {
    mockFetch({ 'GET /api/thing': () => apiError(409, 'EMAIL_TAKEN') });
    expect(await caught(apiFetch('/api/thing', Thing))).toMatchObject({
      status: 409,
      code: 'EMAIL_TAKEN',
    });
  });

  it('turns an HTML 502 into BAD_RESPONSE without leaking the page', async () => {
    mockFetch({
      'GET /api/thing': () =>
        new Response('<html><body>Bad gateway</body></html>', { status: 502 }),
    });
    const error = await caught(apiFetch('/api/thing', Thing));
    expect(error.code).toBe('BAD_RESPONSE');
    expect(error.message).not.toContain('<html');
  });

  it('turns a rejected fetch into NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect((await caught(apiFetch('/api/thing', Thing))).code).toBe('NETWORK_ERROR');
  });

  it('resolves undefined for 204', async () => {
    mockFetch({ 'POST /api/thing': () => new Response(null, { status: 204 }) });
    expect(await apiFetch('/api/thing', z.undefined(), { method: 'POST' })).toBeUndefined();
  });

  it('always sends relative /api paths with no-store and same-origin credentials', async () => {
    const fetchMock = mockFetch({ 'GET /api/thing': () => json(200, { id: '1', name: 'a' }) });
    await apiFetch('/api/thing', Thing);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/^\/api\//);
    expect(init).toMatchObject({ cache: 'no-store', credentials: 'same-origin' });
  });

  it('sets JSON content type for objects and leaves FormData alone', async () => {
    const fetchMock = mockFetch({
      'POST /api/thing': () => json(200, { id: '1', name: 'a' }),
    });
    await apiFetch('/api/thing', Thing, { method: 'POST', body: { a: 1 } });
    await apiFetch('/api/thing', Thing, { method: 'POST', body: new FormData() });
    const [jsonInit, formInit] = fetchMock.mock.calls.map(([, init]) => init ?? {});
    expect(jsonInit?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(jsonInit?.body).toBe('{"a":1}');
    expect(formInit?.headers).toEqual({});
    expect(formInit?.body).toBeInstanceOf(FormData);
  });

  it('calls the unauthenticated handler only for UNAUTHENTICATED', async () => {
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    mockFetch({
      'GET /api/a': () => apiError(401, 'UNAUTHENTICATED'),
      'GET /api/b': () => apiError(401, 'INVALID_CREDENTIALS'),
    });
    await caught(apiFetch('/api/a', Thing));
    expect(handler).toHaveBeenCalledTimes(1);
    await caught(apiFetch('/api/b', Thing));
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
