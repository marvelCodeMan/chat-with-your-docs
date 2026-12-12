import { describe, expect, it } from 'vitest';
import { AskBody, ChatTurn, MAX_QUESTION_CHARS } from './chat';

describe('AskBody', () => {
  it('trims the question', () => {
    expect(AskBody.parse({ question: '  What is the fee?  ' }).question).toBe('What is the fee?');
  });

  it('rejects an empty or whitespace-only question', () => {
    expect(AskBody.safeParse({ question: '' }).success).toBe(false);
    expect(AskBody.safeParse({ question: '   ' }).success).toBe(false);
  });

  it(`accepts ${MAX_QUESTION_CHARS} characters and rejects one more`, () => {
    expect(AskBody.safeParse({ question: 'x'.repeat(MAX_QUESTION_CHARS) }).success).toBe(true);
    expect(AskBody.safeParse({ question: 'x'.repeat(MAX_QUESTION_CHARS + 1) }).success).toBe(false);
  });

  it('rejects a NUL byte, which Postgres text cannot store', () => {
    expect(AskBody.safeParse({ question: 'a\u0000b' }).success).toBe(false);
  });

  it('rejects a non-string question', () => {
    expect(AskBody.safeParse({ question: 42 }).success).toBe(false);
    expect(AskBody.safeParse({}).success).toBe(false);
  });
});

describe('ChatTurn', () => {
  const turn = {
    id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
    question: 'q',
    searchedFor: null,
    answer: 'a [1]',
    outcome: 'answered',
    createdAt: '2026-12-12T10:00:00.000Z',
    citations: [
      {
        n: 1,
        documentId: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
        documentTitle: 'contract.pdf',
        versionNo: 1,
        page: null,
        snippet: 's',
        isOutdated: false,
      },
    ],
  };

  it('accepts a turn with a page-less citation', () => {
    expect(ChatTurn.parse(turn)).toEqual(turn);
  });

  it('rejects an unknown outcome and a page of 0', () => {
    expect(ChatTurn.safeParse({ ...turn, outcome: 'failed' }).success).toBe(false);
    expect(
      ChatTurn.safeParse({ ...turn, citations: [{ ...turn.citations[0], page: 0 }] }).success,
    ).toBe(false);
  });
});
