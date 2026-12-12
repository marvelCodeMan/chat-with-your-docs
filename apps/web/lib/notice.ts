const NOTICES: Record<string, string> = {
  'account-deleted': 'Your account and all your data were deleted.',
};

export function noticeText(key: string | null): string | null {
  return key !== null && Object.hasOwn(NOTICES, key) ? (NOTICES[key] ?? null) : null;
}
