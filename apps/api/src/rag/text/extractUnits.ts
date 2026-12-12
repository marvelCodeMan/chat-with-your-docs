import { rowsWithHeader, type Unit } from '../units';

const SEPARATOR_ROW = /^\|(\s*:?-+:?\s*\|)+\s*$/;

function isTableLine(line: string): boolean {
  return line.startsWith('|') && line.split('|').length - 1 >= 2;
}

function cellsOf(line: string): string[] {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function unitsOfBlock(lines: string[]): Unit[] {
  const units: Unit[] = [];
  let text: string[] = [];
  let table: string[][] = [];

  const flushText = (): void => {
    if (text.length > 0) units.push({ kind: 'text', page: null, text: text.join('\n') });
    text = [];
  };
  const flushTable = (): void => {
    units.push(...rowsWithHeader(table, null));
    table = [];
  };

  for (const line of lines) {
    if (isTableLine(line)) {
      flushText();
      if (!SEPARATOR_ROW.test(line)) table.push(cellsOf(line));
    } else {
      flushTable();
      text.push(line);
    }
  }
  flushText();
  flushTable();
  return units;
}

export function extractUnits(source: string): Unit[] {
  return source
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    )
    .filter((lines) => lines.length > 0)
    .flatMap(unitsOfBlock);
}
