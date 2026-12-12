import { describe, expect, it } from 'vitest';
import { snippetOf } from './snippet';

describe('snippetOf', () => {
  it('keeps a short chunk whole', () => {
    expect(snippetOf('  Notice period is 30 days.  ')).toBe('Notice period is 30 days.');
  });

  it('keeps exactly 1500 characters whole', () => {
    expect(snippetOf('x'.repeat(1500))).toHaveLength(1500);
  });

  it('cuts a long chunk at a word boundary, within 1500 characters, with an ellipsis', () => {
    const snippet = snippetOf('word '.repeat(400));

    expect(snippet.length).toBeLessThanOrEqual(1500);
    expect(snippet.endsWith('word…')).toBe(true);
  });

  it('hard-cuts a chunk with no space to cut at', () => {
    const snippet = snippetOf('x'.repeat(3000));

    expect(snippet).toHaveLength(1500);
    expect(snippet.endsWith('x…')).toBe(true);
  });

  it('never leaves half of a surrogate pair at the cut', () => {
    const snippet = snippetOf(`${'x'.repeat(1498)}😀${'y'.repeat(10)}`);

    expect(snippet.endsWith('x…')).toBe(true);
    expect(snippet).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
