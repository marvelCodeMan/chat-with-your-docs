'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`rounded-md px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600 ${active ? 'font-semibold text-indigo-700' : 'text-neutral-700 hover:text-neutral-900'}`}
    >
      {children}
    </Link>
  );
}
