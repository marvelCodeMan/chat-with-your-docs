import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { useAction } from './useAction';

describe('useAction', () => {
  it('ignores run while the first call is pending', async () => {
    let finish: () => void = () => undefined;
    const fn = vi.fn(() => new Promise<string>((resolve) => (finish = () => resolve('done'))));
    const { result } = renderHook(() => useAction(fn));

    let first: Promise<string | undefined> = Promise.resolve(undefined);
    act(() => {
      first = result.current.run();
    });
    let second: Promise<string | undefined> = Promise.resolve(undefined);
    act(() => {
      second = result.current.run();
    });
    expect(result.current.pending).toBe(true);
    expect(await second).toBeUndefined();

    await act(async () => finish());
    expect(await first).toBe('done');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
  });

  it('stores the error and resolves undefined when fn throws', async () => {
    const { result } = renderHook(() =>
      useAction(() => Promise.reject(new ApiError(409, 'EMAIL_TAKEN', 'x'))),
    );
    await act(async () => {
      expect(await result.current.run()).toBeUndefined();
    });
    expect(result.current.error?.code).toBe('EMAIL_TAKEN');
  });
});
