'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toApiError, type ApiError } from '../api/errors';

// `error` is null when the call was ignored because another one was still pending.
export type ActionResult<R> = { ok: true; value: R } | { ok: false; error: ApiError | null };

export type Action<A extends unknown[], R> = {
  run: (...args: A) => Promise<ActionResult<R>>;
  pending: boolean;
  error: ApiError | null;
  clearError: () => void;
};

export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>): Action<A, R> {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlight = useRef(false);
  const fnRef = useRef(fn);
  const mounted = useRef(true);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (...args: A): Promise<ActionResult<R>> => {
    if (inFlight.current) return { ok: false, error: null };
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      return { ok: true, value: await fnRef.current(...args) };
    } catch (caught) {
      const failure = toApiError(caught);
      if (mounted.current) setError(failure);
      return { ok: false, error: failure };
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { run, pending, error, clearError };
}
