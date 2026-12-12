import type { AbstainReason } from './abstain';
import type { AnswerOutput } from './answerOutput';

export type CheckedAnswer =
  | { outcome: 'answered'; text: string; citedLabels: string[] }
  | {
      outcome: 'abstained';
      reason: Extract<AbstainReason, 'model_declined' | 'no_valid_citation'>;
    };

const MARKER = String.raw`\[\s*s\d+(?:\s*,\s*s\d+)*\s*\]`;
const MARKER_RUN = new RegExp(String.raw`(\s*)((?:${MARKER})+)`, 'gi');
const LABEL = /s(\d+)/gi;
// The UI turns [n] into a citation link (07 C6), so a bare [n] written by the model must not
// survive to point at a source it never cited.
const BARE_NUMBER_MARKER = /\s*\[\d+\]/g;

export function checkCitations(
  output: AnswerOutput,
  contextLabels: readonly string[],
): CheckedAnswer {
  if (!output.answerable) return { outcome: 'abstained', reason: 'model_declined' };
  const known = new Set(contextLabels);
  const citedLabels: string[] = [];

  const text = output.answer
    .replace(BARE_NUMBER_MARKER, '')
    .replace(MARKER_RUN, (_match, space: string, run: string) => {
      const numbers: number[] = [];
      for (const [, digits] of run.matchAll(LABEL)) {
        const label = `S${Number(digits)}`;
        if (!known.has(label)) continue;
        if (!citedLabels.includes(label)) citedLabels.push(label);
        const n = citedLabels.indexOf(label) + 1;
        if (!numbers.includes(n)) numbers.push(n);
      }
      return numbers.length === 0 ? '' : space + numbers.map((n) => `[${n}]`).join('');
    })
    .trim();

  if (citedLabels.length === 0) return { outcome: 'abstained', reason: 'no_valid_citation' };
  return { outcome: 'answered', text, citedLabels };
}
