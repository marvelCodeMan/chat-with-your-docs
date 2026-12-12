import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { useAction, type ActionResult } from './useAction';

describe('useAction', () => {
  it('ignores run while the first call is pending', async () => {
    let finish: () => void = () => undefined;
    const fn = vi.fn(() => new Promise<string>((resolve) => (finish = () => resolve('done'))));
    const { result } = renderHook(() => useAction(fn));

    let first: Promise<ActionResult<string>> = Promise.resolve({ ok: false, error: null });
    act(() => {
      first = result.current.run();
    });
    let second: Promise<ActionResult<string>> = Promise.resolve({ ok: false, error: null });
    act(() => {
      second = result.current.run();
    });
    expect(result.current.pending).toBe(true);
    expect(await second).toEqual({ ok: false, error: null });

    await act(async () => finish());
    expect(await first).toEqual({ ok: true, value: 'done' });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
  });

  it('stores the error and reports failure when fn throws', async () => {
    const { result } = renderHook(() =>
      useAction(() => Promise.reject(new ApiError(409, 'EMAIL_TAKEN', 'x'))),
    );
    await act(async () => {
      const outcome = await result.current.run();
      expect(outcome.ok).toBe(false);
      expect(outcome.ok ? null : outcome.error?.code).toBe('EMAIL_TAKEN');
    });
    expect(result.current.error?.code).toBe('EMAIL_TAKEN');
  });
});
