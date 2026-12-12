'use client';

import type { Citation } from '@chat/shared';
import { splitMarkers } from '@/lib/chat/splitMarkers';
import { citationId } from './citationId';

export type AnswerTextProps = { turnId: string; text: string; citations: readonly Citation[] };

export function citationLabel(citation: Citation): string {
  const page = citation.page === null ? '' : `, page ${citation.page}`;
  return `Citation ${citation.n}: ${citation.documentTitle}${page}`;
}

function jumpTo(turnId: string, n: number): void {
  const target = document.getElementById(citationId(turnId, n));
  target?.scrollIntoView({ block: 'nearest' });
  target?.focus();
}

export function AnswerText({ turnId, text, citations }: AnswerTextProps) {
  const byNumber = new Map(citations.map((citation) => [citation.n, citation]));
  return (
    <p className="text-sm whitespace-pre-wrap text-neutral-900">
      {splitMarkers(text, byNumber.keys()).map((part, i) => {
        if (typeof part === 'string') return <span key={i}>{part}</span>;
        const citation = byNumber.get(part.marker);
        if (!citation) return null;
        return (
          <button
            key={i}
            type="button"
            aria-label={citationLabel(citation)}
            onClick={() => jumpTo(turnId, part.marker)}
            className="mx-0.5 rounded px-1 align-super text-xs font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            [{part.marker}]
          </button>
        );
      })}
    </p>
  );
}
