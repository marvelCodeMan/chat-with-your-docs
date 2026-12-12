import { describe, expect, it } from 'vitest';
import { splitMarkers } from './splitMarkers';

describe('splitMarkers', () => {
  it('turns known markers into parts and keeps the text around them', () => {
    expect(splitMarkers('Fee is 5% [1]. Term is 3 years [2].', [1, 2])).toEqual([
      'Fee is 5% ',
      { marker: 1 },
      '. Term is 3 years ',
      { marker: 2 },
      '.',
    ]);
  });

  it('keeps an unknown marker as literal text', () => {
    expect(splitMarkers('See [3] and [1]', [1])).toEqual(['See [3] and ', { marker: 1 }]);
  });

  it('returns plain text unchanged, and nothing for an empty answer', () => {
    expect(splitMarkers('No markers [x] here', [1])).toEqual(['No markers [x] here']);
    expect(splitMarkers('', [1])).toEqual([]);
  });

  it('handles adjacent markers', () => {
    expect(splitMarkers('Both [1][2]', [1, 2])).toEqual(['Both ', { marker: 1 }, { marker: 2 }]);
  });
});
