'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { noticeText } from '@/lib/notice';

export function Notice() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const key = params.get('notice');
  const [text] = useState(() => noticeText(key));

  useEffect(() => {
    if (key === null) return;
    const rest = new URLSearchParams(params.toString());
    rest.delete('notice');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [key, params, pathname, router]);

  if (!text) return null;
  return (
    <p
      role="status"
      className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
    >
      {text}
    </p>
  );
}
