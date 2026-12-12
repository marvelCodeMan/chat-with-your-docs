import { describe, expect, it } from 'vitest';
import { activeVersion, latestVersion, processingDocument } from '@/test/documentFixtures';
import { documentState } from './documentState';

describe('documentState', () => {
  it('no active version, processing → Processing, reading and indexing', () => {
    expect(documentState(processingDocument())).toEqual({
      badge: 'Processing',
      line: 'Reading and indexing…',
      replaceLabel: 'Replace',
      replaceDisabled: true,
    });
  });

  it('no active version, failed → Failed with the reason and "Upload again"', () => {
    const item = processingDocument({
      latestVersion: latestVersion({ status: 'failed', failureReason: 'No text layer.' }),
    });
    expect(documentState(item)).toEqual({
      badge: 'Failed',
      line: 'No text layer.',
      replaceLabel: 'Upload again',
      replaceDisabled: false,
    });
  });

  it('active is the latest → Ready, no line', () => {
    const active = activeVersion();
    const item = processingDocument({
      activeVersion: active,
      latestVersion: latestVersion({ versionId: active.versionId, status: 'ready' }),
    });
    expect(documentState(item)).toMatchObject({
      badge: 'Ready',
      line: null,
      replaceDisabled: false,
    });
  });

  it('a newer version processing → Ready, updating line, Replace disabled', () => {
    const item = processingDocument({
      activeVersion: activeVersion({ versionNo: 2 }),
      latestVersion: latestVersion({ versionNo: 3, status: 'processing' }),
    });
    expect(documentState(item)).toEqual({
      badge: 'Ready',
      line: "Updating to v3… answers use v2 until it's ready",
      replaceLabel: 'Replace',
      replaceDisabled: true,
    });
  });

  it('a newer version failed → Ready, the failure and which version still answers', () => {
    const noStop = processingDocument({
      activeVersion: activeVersion({ versionNo: 1 }),
      latestVersion: latestVersion({ versionNo: 2, status: 'failed', failureReason: 'Damaged' }),
    });
    expect(documentState(noStop).line).toBe('v2 failed: Damaged. Answers still use v1.');
    const item = processingDocument({
      activeVersion: activeVersion({ versionNo: 2 }),
      latestVersion: latestVersion({ versionNo: 3, status: 'failed', failureReason: 'Damaged.' }),
    });
    expect(documentState(item)).toEqual({
      badge: 'Ready',
      line: 'v3 failed: Damaged. Answers still use v2.',
      replaceLabel: 'Replace',
      replaceDisabled: false,
    });
  });
});
