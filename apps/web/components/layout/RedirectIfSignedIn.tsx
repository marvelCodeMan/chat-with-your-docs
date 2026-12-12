'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { getMe } from '@/lib/api/auth';
import { safeNext } from '@/lib/auth/safeNext';

export function RedirectIfSignedIn() {
  const router = useRouter();
  const next = useSearchParams().get('next');

  useEffect(() => {
    let active = true;
    getMe().then(
      () => {
        if (active) router.replace(safeNext(next));
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [next, router]);

  return null;
}
