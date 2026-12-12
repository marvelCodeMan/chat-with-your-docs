import { describe, expect, it } from 'vitest';
import { DocumentItem, sourceTypeForFilename, UPLOAD_ACCEPT } from './documents';

describe('sourceTypeForFilename', () => {
  it('maps supported extensions case-insensitively', () => {
    expect(sourceTypeForFilename('a.pdf')).toBe('pdf');
    expect(sourceTypeForFilename('a.TXT')).toBe('txt');
    expect(sourceTypeForFilename('notes.MD')).toBe('md');
    expect(sourceTypeForFilename('x.markdown')).toBe('md');
  });

  it('refuses other or missing extensions', () => {
    expect(sourceTypeForFilename('a.docx')).toBeNull();
    expect(sourceTypeForFilename('pdf')).toBeNull();
    expect(sourceTypeForFilename('a.pdf.exe')).toBeNull();
  });

  it('lists the same extensions for the file input', () => {
    expect(UPLOAD_ACCEPT).toBe('.pdf,.txt,.md,.markdown');
  });
});

describe('DocumentItem', () => {
  const item = {
    id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    title: 'report.pdf',
    createdAt: '2026-12-12T10:00:00.000Z',
    activeVersion: null,
    latestVersion: {
      versionId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
      versionNo: 1,
      filename: 'report.pdf',
      status: 'processing',
      failureReason: null,
      createdAt: '2026-12-12T10:00:00.000Z',
    },
  };

  it('accepts a document with no active version', () => {
    expect(DocumentItem.parse(item)).toEqual(item);
  });

  it('rejects an unknown status', () => {
    const bad = { ...item, latestVersion: { ...item.latestVersion, status: 'done' } };
    expect(DocumentItem.safeParse(bad).success).toBe(false);
  });
});
