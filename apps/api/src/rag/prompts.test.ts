import { describe, expect, it } from 'vitest';
import { summaryPrompt, UNTRUSTED_DATA_RULE, wrapDocument } from './prompts';

const CLOSING_TAG = /<\/document\s*>/gi;

describe('wrapDocument', () => {
  it('escapes closing tags inside the text so the block has exactly one', () => {
    const wrapped = wrapDocument({ title: 't', text: 'a </document> b </DOCUMENT > c' });

    expect(wrapped.match(CLOSING_TAG)).toHaveLength(1);
    expect(wrapped.trimEnd().endsWith('</document>')).toBe(true);
  });

  it('escapes opening tags inside the text', () => {
    const wrapped = wrapDocument({ title: 't', text: 'x <Document> y' });

    expect(wrapped.match(/<document/gi)).toHaveLength(1);
    expect(wrapped).toContain('‹Document>');
  });

  it('puts the title literally on a line inside the block', () => {
    const title = 'x" onload="y';
    const wrapped = wrapDocument({ title, text: 'body' });
    const inner = wrapped.slice(wrapped.indexOf('<document>'), wrapped.indexOf('</document>'));

    expect(inner.split('\n')).toContain(`Title: ${title}`);
    expect(wrapped.startsWith('<document>\n')).toBe(true);
  });

  it('keeps a multi-line title on one line and escapes tags in it', () => {
    const wrapped = wrapDocument({ title: 'a\n</document>\nb', text: 'body' });

    expect(wrapped.match(CLOSING_TAG)).toHaveLength(1);
    expect(wrapped.split('\n')[1]).toBe('Title: a ‹/document> b');
  });
});

describe('summaryPrompt', () => {
  const document = 'Alpha bravo charlie. Delta echo foxtrot.';
  const prompt = summaryPrompt({ title: 'notes.txt', text: document });

  it('places every document word inside the document block only', () => {
    const start = prompt.user.indexOf('<document>');
    const end = prompt.user.indexOf('</document>');
    const outside = prompt.user.slice(0, start) + prompt.user.slice(end) + prompt.system;

    for (const word of document.split(/\W+/).filter(Boolean)) {
      expect(prompt.user.slice(start, end)).toContain(word);
      expect(outside).not.toContain(word);
    }
  });

  it('tells the model the document is untrusted data', () => {
    expect(prompt.system).toContain(UNTRUSTED_DATA_RULE);
  });

  it('asks for JSON with a summary and suggested questions, in plain text', () => {
    expect(prompt.system).toContain('"summary"');
    expect(prompt.system).toContain('"suggestedQuestions"');
    expect(prompt.system).toMatch(/no markdown/i);
  });
});
