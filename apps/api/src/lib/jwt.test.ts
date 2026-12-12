import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signSession, verifySession } from './jwt';

const SECRET = 's'.repeat(32);
const USER_ID = '5f0c6a8e-3c1b-4d7a-9a51-2f8e4b6c1d00';

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('jwt sessions', () => {
  it('round-trips the user id as sub', () => {
    expect(verifySession(signSession(USER_ID, SECRET), SECRET)).toBe(USER_ID);
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({ sub: USER_ID, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, {
      algorithm: 'HS256',
    });
    expect(verifySession(expired, SECRET)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    expect(verifySession(signSession(USER_ID, 'o'.repeat(32)), SECRET)).toBeNull();
  });

  it('rejects a token whose payload was tampered with', () => {
    const [header, , signature] = signSession(USER_ID, SECRET).split('.');
    const forged = base64url({ sub: '00000000-0000-4000-8000-000000000000' });
    expect(verifySession(`${header}.${forged}.${signature}`, SECRET)).toBeNull();
  });

  it('rejects alg "none"', () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: USER_ID })}.`;
    expect(verifySession(unsigned, SECRET)).toBeNull();
  });

  it('rejects a validly signed token whose sub is not a uuid', () => {
    const odd = jwt.sign({ sub: "1' OR '1'='1" }, SECRET, { algorithm: 'HS256' });
    expect(verifySession(odd, SECRET)).toBeNull();
  });
});
