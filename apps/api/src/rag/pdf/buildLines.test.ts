import { describe, expect, it } from 'vitest';
import { buildLines, type PositionedItem } from './buildLines';

const FONT = 10;

function item(
  str: string,
  x: number,
  y: number,
  extra: Partial<PositionedItem> = {},
): PositionedItem {
  return { str, x, y, width: str.length * 5, fontSize: FONT, rotated: false, ...extra };
}

function texts(items: PositionedItem[]): string[] {
  return buildLines(items, 1).map((unit) => unit.text);
}

describe('buildLines', () => {
  it('puts items within half a font size vertically on one line', () => {
    expect(texts([item('left', 0, 100), item('right', 25, 100.4)])).toEqual(['left right']);
  });

  it('puts items 12 units apart vertically on separate lines', () => {
    const units = buildLines([item('top', 0, 112), item('bottom', 0, 100)], 1);

    expect(units).toEqual([{ kind: 'text', page: 1, text: 'top\nbottom' }]);
  });

  it('sorts items on a line by x', () => {
    expect(texts([item('c', 12, 100), item('a', 0, 100), item('b', 6, 100)])).toEqual(['abc']);
  });

  it('joins items 1 unit apart without a space', () => {
    expect(texts([item('a', 0, 100), item('b', 6, 100)])).toEqual(['ab']);
  });

  it('joins items 4 units apart with one space', () => {
    expect(texts([item('a', 0, 100), item('b', 9, 100)])).toEqual(['a b']);
  });

  it('turns a 20-unit gap into a cell boundary', () => {
    const units = buildLines([item('a', 0, 100), item('b', 25, 100)], 1);

    expect(units).toEqual([{ kind: 'row', page: 1, text: 'a | b', header: 'a | b' }]);
  });

  it('joins three cells into one row', () => {
    expect(texts([item('a', 0, 100), item('b', 25, 100), item('c', 50, 100)])).toEqual([
      'a | b | c',
    ]);
  });

  it('makes consecutive row lines one table whose header is the first row', () => {
    const units = buildLines(
      [
        item('Quarter', 0, 130),
        item('Revenue', 100, 130),
        item('Q1', 0, 118),
        item('1.0M', 100, 118),
        item('Q2', 0, 106),
        item('2.0M', 100, 106),
      ],
      3,
    );

    expect(units).toEqual([
      { kind: 'row', page: 3, text: 'Quarter | Revenue', header: 'Quarter | Revenue' },
      { kind: 'row', page: 3, text: 'Q1 | 1.0M', header: 'Quarter | Revenue' },
      { kind: 'row', page: 3, text: 'Q2 | 2.0M', header: 'Quarter | Revenue' },
    ]);
  });

  it('emits a rotated item as text, never as a cell', () => {
    const units = buildLines([item('a', 0, 100), item('sideways', 60, 100, { rotated: true })], 1);

    expect(units.every((unit) => unit.kind === 'text')).toBe(true);
    expect(units.map((unit) => unit.text).join('\n')).toContain('sideways');
  });

  it('starts a new paragraph after a vertical gap wider than 1.2 line heights', () => {
    const units = buildLines([item('one', 0, 200), item('two', 0, 188), item('three', 0, 150)], 1);

    expect(units).toEqual([
      { kind: 'text', page: 1, text: 'one\ntwo' },
      { kind: 'text', page: 1, text: 'three' },
    ]);
  });

  it('separates the paragraph before a table from the table', () => {
    const units = buildLines(
      [item('Intro text', 0, 200), item('h1', 0, 188), item('h2', 100, 188)],
      1,
    );

    expect(units.map((unit) => unit.kind)).toEqual(['text', 'row']);
  });

  it('ignores whitespace-only items', () => {
    expect(texts([item('a', 0, 100), item(' ', 5, 100), item('b', 8, 100)])).toEqual(['a b']);
  });

  it('returns nothing for an empty page', () => {
    expect(buildLines([], 1)).toEqual([]);
  });
});
