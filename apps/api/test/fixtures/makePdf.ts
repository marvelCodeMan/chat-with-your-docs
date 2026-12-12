export type TextRun = { x: number; y: number; text: string; size?: number };

type Page = { runs?: TextRun[]; image?: boolean };

function escapePdfText(text: string): string {
  return text.replace(/[\\()]/g, (char) => `\\${char}`);
}

function stream(dict: string, content: string): string {
  return `<< ${dict} /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
}

function contentOf(page: Page): string {
  const text = (page.runs ?? []).map(
    (run) =>
      `BT /F1 ${run.size ?? 10} Tf 1 0 0 1 ${run.x} ${run.y} Tm (${escapePdfText(run.text)}) Tj ET`,
  );
  const image = page.image ? ['q 200 0 0 200 72 500 cm /Im1 Do Q'] : [];
  return [...text, ...image].join('\n');
}

function assemble(objects: string[], trailerExtra = ''): Buffer {
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailerExtra}>>\n`;
  body += `startxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

function buildPdf(pages: Page[], options: { encrypted?: boolean } = {}): Buffer {
  const fontId = 3;
  const imageId = 4;
  const firstPageId = 5;
  const pageIds = pages.map((_, i) => firstPageId + i * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream(
      '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8',
      '\x80',
    ),
  ];
  const resources = `/Font << /F1 ${fontId} 0 R >> /XObject << /Im1 ${imageId} 0 R >>`;
  for (const page of pages) {
    const contentId = objects.length + 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << ${resources} >> /Contents ${contentId} 0 R >>`,
      stream('', contentOf(page)),
    );
  }
  if (!options.encrypted) return assemble(objects);

  const encryptId = objects.length + 1;
  const ownerKey = 'a1'.repeat(32);
  const userKey = 'b2'.repeat(32);
  objects.push(
    `<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${ownerKey}> /U <${userKey}> /P -4 >>`,
  );
  const fileId = '0123456789abcdef0123456789abcdef';
  return assemble(objects, `/Encrypt ${encryptId} 0 R /ID [<${fileId}> <${fileId}>] `);
}

export function textPdf(pages: TextRun[][]): Buffer {
  return buildPdf(pages.map((runs) => ({ runs })));
}

export const TABLE_HEADER = ['Quarter', 'Revenue', 'Growth'];

export const TABLE_ROWS = [
  ['Q1 2022', '1.1M', '3%'],
  ['Q2 2022', '1.3M', '4%'],
  ['Q3 2022', '1.6M', '5%'],
  ['Q4 2022', '1.9M', '6%'],
  ['Q1 2023', '2.2M', '7%'],
  ['Q2 2023', '2.5M', '8%'],
  ['Q3 2023', '2.9M', '9%'],
  ['Q4 2023', '3.2M', '10%'],
  ['Q1 2024', '3.5M', '10%'],
  ['Q2 2024', '3.8M', '11%'],
  ['Q3 2024', '4.2M', '12%'],
  ['Q4 2024', '4.6M', '13%'],
];

const COLUMNS = [72, 220, 340];

function rowRuns(cells: string[], y: number): TextRun[] {
  return cells.map((text, i) => ({ x: COLUMNS[i] ?? 0, y, text }));
}

export function fixturePdfs(): Record<
  'text2Pages' | 'table' | 'scanned' | 'corrupt' | 'encrypted',
  Buffer
> {
  const tableTop = 690;
  const tableRuns = [
    {
      x: 72,
      y: 730,
      text: 'Quarterly results for the last three fiscal years are summarised below.',
    },
    ...rowRuns(TABLE_HEADER, tableTop),
    ...TABLE_ROWS.flatMap((row, i) => rowRuns(row, tableTop - 14 * (i + 1))),
    {
      x: 72,
      y: tableTop - 14 * 14,
      text: 'Growth accelerated through 2024 on new enterprise contracts.',
    },
  ];
  return {
    text2Pages: textPdf([
      [{ x: 72, y: 720, text: 'The code ALPHA-ONE appears only on the first page of this file.' }],
      [{ x: 72, y: 720, text: 'The code BRAVO-TWO appears only on the second page of this file.' }],
    ]),
    table: textPdf([tableRuns]),
    scanned: buildPdf([{ image: true }]),
    corrupt: Buffer.from('%PDF-1.7\n\x00\x13garbage that is not a pdf at all \xff\xfe\n', 'latin1'),
    encrypted: buildPdf(
      [{ runs: [{ x: 72, y: 720, text: 'This text sits behind a password.' }] }],
      { encrypted: true },
    ),
  };
}
