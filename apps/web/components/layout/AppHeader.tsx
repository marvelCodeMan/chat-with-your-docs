'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAction } from '@/lib/hooks/useAction';
import { NavLink } from './NavLink';

export function AppHeader() {
  const { user, logout } = useAuth();
  const signOut = useAction(logout);

  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link
          href="/documents"
          className="font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          Chat With Your Documents
        </Link>
        <nav aria-label="Main" className="flex gap-1">
          <NavLink href="/documents">Documents</NavLink>
          <NavLink href="/chat">Chat</NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden max-w-48 truncate text-sm text-neutral-500 sm:inline">
            {user.email}
          </span>
          <NavLink href="/account">Account</NavLink>
          <Button variant="secondary" loading={signOut.pending} onClick={() => void signOut.run()}>
            Log out
          </Button>
        </div>
      </div>
      {signOut.error ? (
        <div className="mx-auto max-w-5xl px-4 pb-3">
          <ErrorBanner code={signOut.error.code} />
        </div>
      ) : null}
    </header>
  );
}
