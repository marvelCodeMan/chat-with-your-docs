import { EmptyState } from '@/components/ui/EmptyState';

export default function ChatPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Chat</h1>
      <EmptyState
        title="Coming soon"
        line="Asking questions about your documents arrives with chat."
      />
    </section>
  );
}
