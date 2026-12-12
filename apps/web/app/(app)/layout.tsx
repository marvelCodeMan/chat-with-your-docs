import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';
import { AuthProvider } from '@/lib/auth/AuthProvider';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </AuthProvider>
  );
}
