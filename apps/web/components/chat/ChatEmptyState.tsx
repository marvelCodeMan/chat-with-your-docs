'use client';

import type { DocumentsResponse } from '@chat/shared';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

const MAX_SUGGESTIONS = 3;

export type ChatEmptyStateProps = {
  library: DocumentsResponse | undefined;
  onPick: (question: string) => void;
};

export function ChatEmptyState({ library, onPick }: ChatEmptyStateProps) {
  if (library && library.documents.length === 0) {
    return (
      <EmptyState
        title="Upload a document first"
        line="Answers come only from your own documents."
        action={
          <Link
            href="/documents"
            className="text-sm font-medium text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            Go to Documents
          </Link>
        }
      />
    );
  }
  const suggestions = (library?.documents ?? [])
    .flatMap((doc) => doc.activeVersion?.suggestedQuestions ?? [])
    .slice(0, MAX_SUGGESTIONS);
  return (
    <EmptyState
      title="Ask a question about your documents"
      line={suggestions.length > 0 ? 'Or start with one of these:' : 'Answers cite their sources.'}
      action={
        suggestions.length > 0 ? (
          <div className="mt-2 flex flex-col items-center gap-2">
            {suggestions.map((question) => (
              <Button key={question} variant="secondary" onClick={() => onPick(question)}>
                {question}
              </Button>
            ))}
          </div>
        ) : undefined
      }
    />
  );
}
