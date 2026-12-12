'use client';

import { AskBody, MAX_QUESTION_CHARS } from '@chat/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { Button } from '@/components/ui/Button';

const COUNTER_FROM = 900;

// C5: the question from ?q= only fills the box. The param is removed so a reload cannot resend it.
export function usePrefillQuestion(): string {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [prefill] = useState(() => (params.get('q') ?? '').slice(0, MAX_QUESTION_CHARS));
  const hasQ = params.has('q');

  useEffect(() => {
    if (!hasQ) return;
    const rest = new URLSearchParams(params.toString());
    rest.delete('q');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [hasQ, params, pathname, router]);

  return prefill;
}

export type AskFormProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (question: string) => void;
  busy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
};

export function AskForm({ value, onChange, onSubmit, busy, inputRef }: AskFormProps) {
  const parsed = AskBody.safeParse({ question: value });
  const canSend = parsed.success && !busy;
  const over = value.length - MAX_QUESTION_CHARS;

  function send() {
    if (canSend) onSubmit(parsed.data.question);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="flex items-end gap-2">
        <label htmlFor="ask-question" className="sr-only">
          Ask a question about your documents
        </label>
        <textarea
          id="ask-question"
          ref={inputRef}
          rows={2}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask a question about your documents"
          aria-describedby={value.length >= COUNTER_FROM ? 'ask-counter' : undefined}
          className="min-h-[3rem] flex-1 resize-y rounded-md border border-neutral-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600"
        />
        <Button type="submit" disabled={!canSend} loading={busy}>
          Send
        </Button>
      </div>
      {value.length >= COUNTER_FROM ? (
        <p
          id="ask-counter"
          className={`text-right text-xs ${over > 0 ? 'text-red-700' : 'text-neutral-500'}`}
        >
          {`${value.length} / ${MAX_QUESTION_CHARS}`}
          {over > 0 ? ` (${over} over the limit)` : ''}
        </p>
      ) : null}
    </form>
  );
}
