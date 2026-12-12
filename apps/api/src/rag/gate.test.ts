import { describe, expect, it } from 'vitest';
import { abstainMessage } from './abstain';
import { documentsGate, scoreGate, topScore } from './gate';

describe('scoreGate', () => {
  it('abstains with low_score just under the threshold', () => {
    expect(scoreGate(0.599, 0.6)).toBe('low_score');
  });

  it('passes at exactly the threshold', () => {
    expect(scoreGate(0.6, 0.6)).toBeNull();
  });

  it('abstains with low_score when there are no candidates', () => {
    expect(scoreGate(topScore([]), 0.6)).toBe('low_score');
  });

  it('abstains on a negative similarity even with a threshold of 0', () => {
    expect(scoreGate(-0.2, 0)).toBe('low_score');
    expect(scoreGate(0, 0)).toBeNull();
  });
});

describe('topScore', () => {
  it('is the highest similarity, not the first candidate’s', () => {
    expect(topScore([{ similarity: 0.4 }, { similarity: 0.9 }, { similarity: 0.7 }])).toBe(0.9);
  });

  it('is null without candidates', () => {
    expect(topScore([])).toBeNull();
  });
});

describe('documentsGate', () => {
  it('abstains with no_documents when the user has no ready document', () => {
    expect(documentsGate(false)).toBe('no_documents');
    expect(documentsGate(true)).toBeNull();
  });
});

describe('abstainMessage', () => {
  it('points a user without documents at the Documents page', () => {
    expect(abstainMessage('no_documents')).toMatch(/Upload one on the Documents page/);
  });

  it('uses one not-found message for every other reason', () => {
    for (const reason of ['low_score', 'model_declined', 'no_valid_citation'] as const) {
      expect(abstainMessage(reason)).toBe("I couldn't find this in your documents.");
    }
  });
});
