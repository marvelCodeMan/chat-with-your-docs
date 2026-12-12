import { describe, expect, it } from 'vitest';
import { LoginBody, SignupBody } from './auth';

const valid = { email: 'a@x.com', password: 'password' };

describe('SignupBody', () => {
  it('trims and lowercases the email', () => {
    expect(SignupBody.parse({ ...valid, email: '  Alice@Example.COM ' }).email).toBe(
      'alice@example.com',
    );
  });

  it('rejects a malformed email', () => {
    expect(SignupBody.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
  });

  it('rejects an email over 254 characters', () => {
    const email = `${'a'.repeat(250)}@x.com`;
    expect(SignupBody.safeParse({ ...valid, email }).success).toBe(false);
  });

  it('measures the password in UTF-8 bytes: 8–72', () => {
    expect(SignupBody.safeParse({ ...valid, password: 'x'.repeat(7) }).success).toBe(false);
    expect(SignupBody.safeParse({ ...valid, password: 'x'.repeat(8) }).success).toBe(true);
    expect(SignupBody.safeParse({ ...valid, password: 'x'.repeat(72) }).success).toBe(true);
    expect(SignupBody.safeParse({ ...valid, password: 'x'.repeat(73) }).success).toBe(false);
  });

  it('rejects 30 emoji (120 bytes) even though that is only 60 UTF-16 units', () => {
    expect(SignupBody.safeParse({ ...valid, password: '😀'.repeat(30) }).success).toBe(false);
  });
});

describe('LoginBody', () => {
  it('normalises the email the same way as signup', () => {
    expect(LoginBody.parse({ ...valid, email: ' A@X.com' }).email).toBe('a@x.com');
  });
});
