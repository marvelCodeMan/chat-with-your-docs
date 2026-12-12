import { describe, expect, it } from 'vitest';
import { extractUnits } from './extractUnits';

describe('extractUnits', () => {
  it('turns a markdown table into row units and drops the separator', () => {
    const units = extractUnits('| A | B |\n|---|---|\n| 1 | 2 |');

    expect(units).toEqual([
      { kind: 'row', page: null, text: 'A | B', header: 'A | B' },
      { kind: 'row', page: null, text: '1 | 2', header: 'A | B' },
    ]);
  });

  it('drops separator rows written with colons and spaces', () => {
    const units = extractUnits('| A | B |\n| :--- | ---: |\n| 1 | 2 |');

    expect(units.map((unit) => unit.text)).toEqual(['A | B', '1 | 2']);
  });

  it('reads CRLF input the same as LF input', () => {
    const lf = 'Intro line\nsecond line\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nOutro';

    expect(extractUnits(lf.replaceAll('\n', '\r\n'))).toEqual(extractUnits(lf));
  });

  it('splits paragraphs on blank lines', () => {
    const units = extractUnits('First paragraph\ncontinues here.\n\n\nSecond paragraph.');

    expect(units).toEqual([
      { kind: 'text', page: null, text: 'First paragraph\ncontinues here.' },
      { kind: 'text', page: null, text: 'Second paragraph.' },
    ]);
  });

  it('gives every unit a null page', () => {
    const units = extractUnits('# Title\n\ntext\n\n| A | B |\n| 1 | 2 |');

    expect(units.length).toBeGreaterThan(0);
    expect(units.every((unit) => unit.page === null)).toBe(true);
  });

  it('starts a new table header after a non-table line', () => {
    const units = extractUnits('| A | B |\n| 1 | 2 |\nbetween\n| C | D |\n| 3 | 4 |');

    expect(units).toEqual([
      { kind: 'row', page: null, text: 'A | B', header: 'A | B' },
      { kind: 'row', page: null, text: '1 | 2', header: 'A | B' },
      { kind: 'text', page: null, text: 'between' },
      { kind: 'row', page: null, text: 'C | D', header: 'C | D' },
      { kind: 'row', page: null, text: '3 | 4', header: 'C | D' },
    ]);
  });

  it('keeps a line with a single pipe as text', () => {
    expect(extractUnits('| not a table')).toEqual([
      { kind: 'text', page: null, text: '| not a table' },
    ]);
  });

  it('returns nothing for whitespace-only input', () => {
    expect(extractUnits('  \n\n \t ')).toEqual([]);
  });
});
