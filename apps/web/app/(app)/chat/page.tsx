'use client';

import { CHAT_HISTORY_LIMIT, type ChatTurn } from '@chat/shared';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AskForm, usePrefillQuestion } from '@/components/chat/AskForm';
import { ChatEmptyState } from '@/components/chat/ChatEmptyState';
import { ChatLog } from '@/components/chat/ChatLog';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Spinner } from '@/components/ui/Spinner';
import { ask, clearHistory, getHistory } from '@/lib/api/chat';
import { listDocuments } from '@/lib/api/documents';
import { useAction } from '@/lib/hooks/useAction';
import { useResource } from '@/lib/hooks/useResource';

const RATE_LIMITED_TEXT = "You're asking quickly. Wait a moment before the next question.";

function ChatView() {
  const prefill = usePrefillQuestion();
  const history = useResource(getHistory);
  const library = useResource(listDocuments);
  const asking = useAction(ask);
  const clearing = useAction(clearHistory);
  const input = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(prefill);
  const [added, setAdded] = useState<ChatTurn[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (prefill) input.current?.focus();
  }, [prefill]);

  const turns = [...(history.data ?? []), ...added].slice(-CHAT_HISTORY_LIMIT);

  function fill(question: string) {
    setDraft(question);
    input.current?.focus();
  }

  async function submit(question: string) {
    setPendingQuestion(question);
    setDraft('');
    const result = await asking.run(question);
    setPendingQuestion(null);
    if (result.ok) setAdded((previous) => [...previous, result.value]);
    else if (result.error) setDraft(question);
    input.current?.focus();
  }

  async function clear() {
    const result = await clearing.run();
    if (!result.ok) return;
    setAdded([]);
    setConfirmClear(false);
    history.reload();
  }

  const empty = history.data !== undefined && turns.length === 0 && pendingQuestion === null;

  return (
    <section className="flex h-[calc(100dvh-9rem)] min-h-[24rem] flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Chat</h1>
        <Button
          variant="secondary"
          disabled={turns.length === 0}
          onClick={() => {
            clearing.clearError();
            setConfirmClear(true);
          }}
        >
          Clear chat
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {history.data === undefined && history.loading ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : null}
        {history.error ? <ErrorBanner code={history.error.code} onRetry={history.reload} /> : null}
        {empty ? <ChatEmptyState library={library.data} onPick={fill} /> : null}
        <ChatLog turns={turns} pendingQuestion={pendingQuestion} onAskAgain={fill} />
      </div>

      {asking.error ? (
        <ErrorBanner
          code={asking.error.code}
          {...(asking.error.code === 'RATE_LIMITED' ? { message: RATE_LIMITED_TEXT } : {})}
        />
      ) : null}
      <AskForm
        value={draft}
        onChange={setDraft}
        onSubmit={(question) => void submit(question)}
        busy={pendingQuestion !== null}
        inputRef={input}
      />

      <ConfirmDialog
        open={confirmClear}
        title="Clear chat?"
        body="Delete all your questions and answers? This can't be undone."
        confirmLabel="Clear chat"
        onConfirm={clear}
        onClose={() => setConfirmClear(false)}
      >
        {clearing.error ? <ErrorBanner code={clearing.error.code} /> : null}
      </ConfirmDialog>
    </section>
  );
}

// useSearchParams (the ?q= prefill) needs a Suspense boundary on a statically rendered page.
export default function ChatPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <ChatView />
    </Suspense>
  );
}
