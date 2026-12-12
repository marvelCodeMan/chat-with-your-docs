'use client';

import type { ChatTurn } from '@chat/shared';
import { Button } from '@/components/ui/Button';
import { AnswerText } from './AnswerText';
import { CitationList } from './CitationList';

export type TurnViewProps = { turn: ChatTurn; onAskAgain: (question: string) => void };

export function QuestionBubble({ question }: { question: string }) {
  return (
    <p className="ml-auto max-w-[85%] rounded-lg bg-indigo-600 px-3 py-2 text-sm break-words whitespace-pre-wrap text-white">
      {question}
    </p>
  );
}

function InfoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 fill-current">
      <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 12H9V9h2v5Zm0-7H9V5h2v2Z" />
    </svg>
  );
}

export function TurnView({ turn, onAskAgain }: TurnViewProps) {
  const outdated = turn.citations.some((citation) => citation.isOutdated);
  return (
    <article data-outcome={turn.outcome} className="flex flex-col gap-2">
      <QuestionBubble question={turn.question} />
      {turn.searchedFor !== null ? (
        <p className="ml-auto max-w-[85%] text-xs break-words text-neutral-500">
          Searched for: {turn.searchedFor}
        </p>
      ) : null}
      {turn.outcome === 'abstained' ? (
        <div className="flex max-w-[85%] gap-2 rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
          <InfoIcon />
          <div className="flex flex-col gap-1">
            <p className="whitespace-pre-wrap">{turn.answer}</p>
            <p className="text-xs text-neutral-500">
              Try rephrasing, or check that the document is Ready.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex max-w-[85%] flex-col gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2">
          <AnswerText turnId={turn.id} text={turn.answer} citations={turn.citations} />
          {outdated ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800">
              <span>This answer is based on an older version of a document.</span>
              <Button variant="secondary" onClick={() => onAskAgain(turn.question)}>
                Ask again
              </Button>
            </div>
          ) : null}
          {turn.citations.length > 0 ? (
            <CitationList turnId={turn.id} citations={turn.citations} />
          ) : null}
        </div>
      )}
    </article>
  );
}
