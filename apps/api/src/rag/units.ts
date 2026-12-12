export type TextUnit = { kind: 'text'; page: number | null; text: string };

export type RowUnit = { kind: 'row'; page: number | null; text: string; header: string };

export type Unit = TextUnit | RowUnit;

export const CELL_SEPARATOR = ' | ';

export function rowsWithHeader(cellRows: string[][], page: number | null): RowUnit[] {
  const texts = cellRows.map((cells) => cells.join(CELL_SEPARATOR));
  const header = texts[0] ?? '';
  return texts.map((text) => ({ kind: 'row', page, text, header }));
}
