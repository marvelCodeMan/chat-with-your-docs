'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toApiError, type ApiError } from '../api/errors';

export type ResourceOptions<T> = {
  pollMs?: number;
  pollWhile?: (data: T) => boolean;
};

type State<T> = { data: T | undefined; error: ApiError | null; loading: boolean };

export type Resource<T> = State<T> & { reload: () => void };

export function useResource<T>(
  load: () => Promise<T>,
  options: ResourceOptions<T> = {},
): Resource<T> {
  const [state, setState] = useState<State<T>>({ data: undefined, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  const optionsRef = useRef(options);

  useEffect(() => {
    loadRef.current = load;
    optionsRef.current = options;
  });

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick(): Promise<void> {
      try {
        const data = await loadRef.current();
        if (!active) return;
        setState({ data, error: null, loading: false });
        const { pollMs, pollWhile } = optionsRef.current;
        if (pollMs !== undefined && pollWhile?.(data)) {
          timer = setTimeout(() => void tick(), pollMs);
        }
      } catch (caught) {
        if (active) setState((prev) => ({ ...prev, error: toApiError(caught), loading: false }));
      }
    }

    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload };
}
