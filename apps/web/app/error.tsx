'use client';

import { Button } from '@/components/ui/Button';

export default function ErrorPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 p-10 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-neutral-600">Please reload the page and try again.</p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </main>
  );
}
