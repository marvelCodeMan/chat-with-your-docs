import { Suspense, type ReactNode } from 'react';
import { RedirectIfSignedIn } from '@/components/layout/RedirectIfSignedIn';
import { Notice } from '@/components/ui/Notice';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
        <p className="text-center text-lg font-semibold">Chat With Your Documents</p>
        <Suspense fallback={null}>
          <RedirectIfSignedIn />
          <Notice />
        </Suspense>
        {children}
      </div>
    </main>
  );
}
