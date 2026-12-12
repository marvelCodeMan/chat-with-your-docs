'use client';

import type { DocumentItem } from '@chat/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { documentState, type Badge } from '@/lib/documents/documentState';

const BADGE_STYLES: Record<Badge, string> = {
  Processing: 'bg-amber-100 text-amber-800',
  Failed: 'bg-red-100 text-red-800',
  Ready: 'bg-green-100 text-green-800',
};

const LONG_SUMMARY_CHARS = 280;

export type DocumentCardProps = {
  item: DocumentItem;
  onReplace: (item: DocumentItem) => void;
  onDelete: (item: DocumentItem) => void;
};

function metaLine({ activeVersion, latestVersion }: DocumentItem): string {
  const shown = activeVersion ?? latestVersion;
  const parts = [`v${shown.versionNo}`, shown.filename];
  const pages = activeVersion?.pageCount;
  if (pages) parts.push(`${pages} ${pages === 1 ? 'page' : 'pages'}`);
  return parts.join(' · ');
}

function Summary({ text }: { text: string | null }) {
  const [expanded, setExpanded] = useState(false);
  if (text === null) return <p className="text-sm text-neutral-500 italic">Summary unavailable</p>;
  const long = text.length > LONG_SUMMARY_CHARS;
  return (
    <div className="flex flex-col items-start gap-1">
      <p
        className={`text-sm whitespace-pre-wrap text-neutral-700 ${expanded ? '' : 'line-clamp-4'}`}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          className="text-sm text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

export function DocumentCard({ item, onReplace, onDelete }: DocumentCardProps) {
  const state = documentState(item);
  const active = item.activeVersion;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-semibold break-words">{item.title}</h2>
          <p className="text-xs break-words text-neutral-500">{metaLine(item)}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[state.badge]}`}
        >
          {state.badge}
        </span>
      </div>
      {state.line ? (
        <p
          className={`text-sm break-words ${state.badge === 'Failed' ? 'text-red-700' : 'text-neutral-600'}`}
        >
          {state.line}
        </p>
      ) : null}
      {active ? <Summary text={active.summary} /> : null}
      {active && active.suggestedQuestions.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {active.suggestedQuestions.map((question) => (
            <li key={question}>
              <Link
                href={`/chat?q=${encodeURIComponent(question)}`}
                className="text-sm text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                {question}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="secondary"
          disabled={state.replaceDisabled}
          onClick={() => onReplace(item)}
          aria-label={`${state.replaceLabel} '${item.title}'`}
        >
          {state.replaceLabel}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onDelete(item)}
          aria-label={`Delete '${item.title}'`}
        >
          Delete
        </Button>
      </div>
    </li>
  );
}
