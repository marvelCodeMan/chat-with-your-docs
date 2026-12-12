import { EmptyState } from '@/components/ui/EmptyState';

export default function DocumentsPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Documents</h1>
      <EmptyState
        title="Coming soon"
        line="Uploading and managing documents arrives with the library."
      />
    </section>
  );
}
