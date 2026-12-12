'use client';

import type { Citation } from '@chat/shared';
import { useState } from 'react';
import { citationId } from './citationId';

const LONG_SNIPPET_CHARS = 160;

function heading(citation: Citation): string {
  const parts = [`[${citation.n}] ${citation.documentTitle}`];
  if (citation.page !== null) parts.push(`p. ${citation.page}`);
  parts.push(`v${citation.versionNo}`);
  return parts.join(' · ');
}

function CitationCard({ turnId, citation }: { turnId: string; citation: Citation }) {
  const [expanded, setExpanded] = useState(false);
  const long = citation.snippet.length > LONG_SNIPPET_CHARS;
  return (
    <li
      id={citationId(turnId, citation.n)}
      tabIndex={-1}
      className="flex flex-col gap-1 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-words text-neutral-800">{heading(citation)}</span>
        {citation.isOutdated ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
            {`Based on an older version (v${citation.versionNo})`}
          </span>
        ) : null}
      </div>
      <p
        className={`break-words whitespace-pre-wrap text-neutral-600 ${expanded ? '' : 'line-clamp-2'}`}
      >
        {citation.snippet}
      </p>
      {long ? (
        <button
          type="button"
          className="self-start text-xs text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </li>
  );
}

export function CitationList({
  turnId,
  citations,
}: {
  turnId: string;
  citations: readonly Citation[];
}) {
  return (
    <ol aria-label="Sources" className="flex flex-col gap-2">
      {citations.map((citation) => (
        <CitationCard key={citation.n} turnId={turnId} citation={citation} />
      ))}
    </ol>
  );
}
