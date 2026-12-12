'use client';

import { CHAT_HISTORY_LIMIT, type ChatTurn } from '@chat/shared';
import { useEffect, useRef } from 'react';
import { SpinnerIcon } from '@/components/ui/Spinner';
import { QuestionBubble, TurnView } from './TurnView';

export type ChatLogProps = {
  turns: readonly ChatTurn[];
  pendingQuestion: string | null;
  onAskAgain: (question: string) => void;
};

export function ChatLog({ turns, pendingQuestion, onAskAgain }: ChatLogProps) {
  const end = useRef<HTMLDivElement>(null);
  const lastTurnId = turns.at(-1)?.id;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [lastTurnId, pendingQuestion]);

  return (
    <div role="log" aria-live="polite" aria-label="Conversation" className="flex flex-col gap-6">
      {turns.length >= CHAT_HISTORY_LIMIT ? (
        <p className="text-center text-xs text-neutral-500">
          {`Showing your latest ${CHAT_HISTORY_LIMIT} questions`}
        </p>
      ) : null}
      {turns.map((turn) => (
        <TurnView key={turn.id} turn={turn} onAskAgain={onAskAgain} />
      ))}
      {pendingQuestion !== null ? (
        <div className="flex flex-col gap-2">
          <QuestionBubble question={pendingQuestion} />
          <p role="status" className="flex items-center gap-2 text-sm text-neutral-500">
            <SpinnerIcon />
            Searching your documents…
          </p>
        </div>
      ) : null}
      <div ref={end} />
    </div>
  );
}
