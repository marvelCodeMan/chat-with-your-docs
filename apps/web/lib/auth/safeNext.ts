const PROTECTED_ROOTS = ['/documents', '/chat', '/account'];
const FALLBACK = '/documents';

export function safeNext(next: string | null | undefined): string {
  if (!next) return FALLBACK;
  const allowed = PROTECTED_ROOTS.some(
    (root) => next === root || next.startsWith(`${root}/`) || next.startsWith(`${root}?`),
  );
  return allowed ? next : FALLBACK;
}
