import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { useResource } from './useResource';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const flush = () => act(async () => vi.advanceTimersByTimeAsync(0));
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

describe('useResource', () => {
  it('polls every pollMs while pollWhile holds and stops when it turns false', async () => {
    const values = ['processing', 'processing', 'ready'];
    const load = vi.fn(async () => values.shift() ?? 'ready');
    const { result } = renderHook(() =>
      useResource(load, { pollMs: 2000, pollWhile: (data) => data === 'processing' }),
    );
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    await advance(2000);
    expect(load).toHaveBeenCalledTimes(2);
    await advance(2000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(result.current.data).toBe('ready');
    await advance(10_000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('keeps the last data, sets the error and stops polling when a poll fails; reload resumes', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('processing')
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
      .mockResolvedValue('processing');
    const { result } = renderHook(() => useResource(load, { pollMs: 1000, pollWhile: () => true }));
    await flush();
    await advance(1000);
    expect(result.current.data).toBe('processing');
    expect(result.current.error?.code).toBe('NETWORK_ERROR');
    await advance(5000);
    expect(load).toHaveBeenCalledTimes(2);

    act(() => result.current.reload());
    await flush();
    expect(load).toHaveBeenCalledTimes(3);
    expect(result.current.error).toBeNull();
    await advance(1000);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('makes no further calls after unmount', async () => {
    const load = vi.fn(async () => 'processing');
    const { unmount } = renderHook(() =>
      useResource(load, { pollMs: 1000, pollWhile: () => true }),
    );
    await flush();
    unmount();
    await advance(5000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
