import { describe, expect, it } from 'vitest';
import { checkCitations } from './citations';

const CONTEXT = ['S1', 'S2', 'S3', 'S4'];
const answered = (answer: string) => checkCitations({ answerable: true, answer }, CONTEXT);

describe('checkCitations', () => {
  it('drops unknown markers and renumbers the valid ones by first appearance', () => {
    expect(answered('Fee is 5% [S2]. Term 3 years [S5][S2].')).toEqual({
      outcome: 'answered',
      text: 'Fee is 5% [1]. Term 3 years [1].',
      citedLabels: ['S2'],
    });
  });

  it('splits a grouped marker into one marker per source', () => {
    expect(answered('[S1, S3] x')).toEqual({
      outcome: 'answered',
      text: '[1][2] x',
      citedLabels: ['S1', 'S3'],
    });
  });

  it('accepts lowercase labels and spaces inside the brackets', () => {
    expect(answered('Net 30 [s3]. Late fee [ S1 ,s3 ].')).toEqual({
      outcome: 'answered',
      text: 'Net 30 [1]. Late fee [2][1].',
      citedLabels: ['S3', 'S1'],
    });
  });

  it('numbers in order of first appearance, not label order', () => {
    expect(answered('A [S4]. B [S1]. C [S4].')).toMatchObject({
      text: 'A [1]. B [2]. C [1].',
      citedLabels: ['S4', 'S1'],
    });
  });

  it('collapses a repeated label inside one run of markers', () => {
    expect(answered('A [S2][S2][s2].')).toMatchObject({ text: 'A [1].' });
  });

  it('removes an invalid marker together with the space before it', () => {
    expect(answered('A [S1]. B [S9]. C [S0].')).toMatchObject({ text: 'A [1]. B. C.' });
  });

  it('abstains with no_valid_citation when only unknown labels are cited', () => {
    expect(answered('The fee is 5% [S9].')).toEqual({
      outcome: 'abstained',
      reason: 'no_valid_citation',
    });
  });

  it('abstains when the answer has no markers at all', () => {
    expect(answered('The fee is 5%.')).toEqual({
      outcome: 'abstained',
      reason: 'no_valid_citation',
    });
  });

  it('abstains with model_declined when answerable is false, even with valid markers', () => {
    expect(checkCitations({ answerable: false, answer: 'Maybe 5% [S1].' }, CONTEXT)).toEqual({
      outcome: 'abstained',
      reason: 'model_declined',
    });
  });

  it('strips bare numeric markers the model wrote, so they cannot pose as citations', () => {
    expect(answered('See clause [2]. The fee is 5% [S3].')).toEqual({
      outcome: 'answered',
      text: 'See clause. The fee is 5% [1].',
      citedLabels: ['S3'],
    });
    expect(answered('Only [1] here.')).toMatchObject({ reason: 'no_valid_citation' });
  });

  it('treats S01 as S1 and ignores labels without brackets', () => {
    expect(answered('S2 says so [S01].')).toMatchObject({
      text: 'S2 says so [1].',
      citedLabels: ['S1'],
    });
  });

  it('abstains when the context is empty', () => {
    expect(checkCitations({ answerable: true, answer: 'x [S1]' }, [])).toMatchObject({
      outcome: 'abstained',
      reason: 'no_valid_citation',
    });
  });
});
