import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 p-10 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link href="/documents" className="text-indigo-700 underline">
        Back to Documents
      </Link>
    </main>
  );
}
