import { rowsWithHeader, type Unit } from '../units';

export type PositionedItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  rotated: boolean;
};

const SAME_LINE = 0.5;
const NO_SPACE_GAP = 0.15;
const CELL_GAP = 1.0;
const LINE_HEIGHT = 1.2;
const PARAGRAPH_GAP_LINES = 1.2;

type Line = { y: number; fontSize: number; cells: string[] };

function groupByBaseline(items: PositionedItem[]): PositionedItem[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PositionedItem[][] = [];
  for (const item of sorted) {
    const current = lines.at(-1);
    const anchor = current?.[0];
    if (current && anchor && Math.abs(anchor.y - item.y) <= SAME_LINE * anchor.fontSize) {
      current.push(item);
    } else {
      lines.push([item]);
    }
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

function toLine(items: PositionedItem[]): Line | null {
  const first = items[0];
  if (!first) return null;
  const cells: string[] = [first.str];
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1];
    const item = items[i];
    if (!prev || !item) continue;
    const gap = item.x - (prev.x + prev.width);
    if (gap >= CELL_GAP * prev.fontSize) {
      cells.push(item.str);
    } else {
      const glue = gap < NO_SPACE_GAP * prev.fontSize ? '' : ' ';
      cells[cells.length - 1] += glue + item.str;
    }
  }
  const trimmed = cells.map((cell) => cell.trim()).filter((cell) => cell.length > 0);
  return trimmed.length > 0 ? { y: first.y, fontSize: first.fontSize, cells: trimmed } : null;
}

function linesOf(items: PositionedItem[]): Line[] {
  const visible = items.filter((item) => item.str.trim().length > 0);
  const straight = groupByBaseline(visible.filter((item) => !item.rotated));
  const rotated = visible
    .filter((item) => item.rotated)
    .map((item) => ({ y: item.y, fontSize: item.fontSize, cells: [item.str.trim()] }));
  return [...straight.map(toLine).filter((line) => line !== null), ...rotated].sort(
    (a, b) => b.y - a.y,
  );
}

export function buildLines(items: PositionedItem[], page: number): Unit[] {
  const units: Unit[] = [];
  let paragraph: string[] = [];
  let paragraphY = 0;
  let table: string[][] = [];

  const flushParagraph = (): void => {
    if (paragraph.length > 0) units.push({ kind: 'text', page, text: paragraph.join('\n') });
    paragraph = [];
  };
  const flushTable = (): void => {
    units.push(...rowsWithHeader(table, page));
    table = [];
  };

  for (const line of linesOf(items)) {
    if (line.cells.length >= 2) {
      flushParagraph();
      table.push(line.cells);
      continue;
    }
    flushTable();
    const gap = paragraphY - line.y;
    if (paragraph.length > 0 && gap > PARAGRAPH_GAP_LINES * LINE_HEIGHT * line.fontSize) {
      flushParagraph();
    }
    paragraph.push(line.cells.join(' '));
    paragraphY = line.y;
  }
  flushParagraph();
  flushTable();
  return units;
}
