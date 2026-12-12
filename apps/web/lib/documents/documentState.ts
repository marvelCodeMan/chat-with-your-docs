import type { DocumentItem } from '@chat/shared';

export type Badge = 'Processing' | 'Failed' | 'Ready';

export type DocumentState = {
  badge: Badge;
  line: string | null;
  replaceLabel: 'Replace' | 'Upload again';
  replaceDisabled: boolean;
};

// Failure reasons are full sentences already; the template must not add a second period.
function sentence(text: string | null): string {
  const trimmed = (text ?? '').trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export function documentState({ activeVersion, latestVersion }: DocumentItem): DocumentState {
  const processing = latestVersion.status === 'processing';
  const base = { replaceLabel: 'Replace' as const, replaceDisabled: processing };
  if (!activeVersion) {
    if (processing) return { ...base, badge: 'Processing', line: 'Reading and indexing…' };
    if (latestVersion.status === 'failed') {
      return {
        ...base,
        badge: 'Failed',
        line: latestVersion.failureReason,
        replaceLabel: 'Upload again',
      };
    }
    return { ...base, badge: 'Ready', line: null };
  }
  if (activeVersion.versionId === latestVersion.versionId) {
    return { ...base, badge: 'Ready', line: null };
  }
  const next = latestVersion.versionNo;
  const current = activeVersion.versionNo;
  if (processing) {
    return {
      ...base,
      badge: 'Ready',
      line: `Updating to v${next}… answers use v${current} until it's ready`,
    };
  }
  if (latestVersion.status === 'failed') {
    return {
      ...base,
      badge: 'Ready',
      line: `v${next} failed: ${sentence(latestVersion.failureReason)} Answers still use v${current}.`,
    };
  }
  return { ...base, badge: 'Ready', line: null };
}
