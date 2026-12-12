'use client';

import type { User } from '@chat/shared';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Spinner } from '@/components/ui/Spinner';
import { getMe, logout as apiLogout } from '../api/auth';
import { setUnauthenticatedHandler } from '../api/errors';
import { useResource } from '../hooks/useResource';
import { fullPageLoad } from '../navigation/fullPageLoad';

type AuthContextValue = {
  user: User;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function loginUrl(): string {
  const here = `${window.location.pathname}${window.location.search}`;
  return `/login?next=${encodeURIComponent(here)}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const me = useResource(getMe);
  const user = me.data;
  const unauthenticated = me.error?.code === 'UNAUTHENTICATED';

  useEffect(() => {
    if (unauthenticated) router.replace(loginUrl());
  }, [unauthenticated, router]);

  useEffect(() => {
    if (!user) return;
    setUnauthenticatedHandler(() => fullPageLoad(loginUrl()));
    return () => setUnauthenticatedHandler(null);
  }, [user]);

  const logout = useCallback(async () => {
    await apiLogout();
    fullPageLoad('/login');
  }, []);

  const value = useMemo(() => (user ? { user, logout } : null), [user, logout]);

  if (value) return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
  if (me.error && !unauthenticated) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorBanner code={me.error.code} onRetry={me.reload} />
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  );
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
