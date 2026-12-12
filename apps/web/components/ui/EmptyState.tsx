import type { ReactNode } from 'react';

export type EmptyStateProps = {
  title: string;
  line: string;
  action?: ReactNode;
};

export function EmptyState({ title, line, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-6 py-10 text-center">
      <p className="font-medium text-neutral-800">{title}</p>
      <p className="text-sm text-neutral-500">{line}</p>
      {action ?? null}
    </div>
  );
}
