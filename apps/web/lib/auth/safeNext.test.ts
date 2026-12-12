import { describe, expect, it } from 'vitest';
import { safeNext } from './safeNext';

describe('safeNext', () => {
  it.each(['/chat', '/documents?x=1', '/account', '/chat?q=fee', '/documents/abc'])(
    'keeps the protected path %s',
    (next) => {
      expect(safeNext(next)).toBe(next);
    },
  );

  it.each([
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    '/login',
    '/chatroom',
    '',
    null,
    undefined,
  ])('falls back to /documents for %s', (next) => {
    expect(safeNext(next)).toBe('/documents');
  });
});
