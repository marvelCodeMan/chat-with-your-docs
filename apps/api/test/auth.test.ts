import { AuthResponse, ErrorResponse } from '@chat/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool';
import { captureLogs } from './helpers/captureLogs';
import {
  activate,
  insertChunk,
  insertCitation,
  insertDocument,
  insertTurn,
  insertUser,
  insertVersion,
  rowCountsFor,
} from './helpers/fixtures';
import { testApp } from './helpers/testApp';

const credentials = { email: 'a@x.com', password: 'password-123' };

function sessionCookie(res: request.Response): string {
  const cookies = res.get('Set-Cookie') ?? [];
  const session = cookies.find((cookie) => cookie.startsWith('session='));
  if (!session) throw new Error('no session cookie set');
  return session;
}

async function userCount(email: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM users WHERE email = $1',
    [email],
  );
  return rows[0]?.n ?? -1;
}

describe('auth API flow', () => {
  it('signs up, reads me, logs out, logs back in', async () => {
    const agent = request.agent(testApp());

    const signup = await agent.post('/api/auth/signup').send(credentials);
    expect(signup.status).toBe(201);
    expect(AuthResponse.parse(signup.body).user.email).toBe('a@x.com');
    const cookie = sessionCookie(signup);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(AuthResponse.parse(me.body).user).toEqual(AuthResponse.parse(signup.body).user);

    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    const login = await agent.post('/api/auth/login').send(credentials);
    expect(login.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('normalises the email and refuses a second account for it', async () => {
    const app = testApp();
    await request(app).post('/api/auth/signup').send(credentials);
    const again = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'A@X.com', password: 'another-password' });
    expect(again.status).toBe(409);
    expect(ErrorResponse.parse(again.body).error.code).toBe('EMAIL_TAKEN');
    expect(await userCount('a@x.com')).toBe(1);
  });

  it('gives identical 401 bodies for a wrong password and an unknown email', async () => {
    const app = testApp();
    await request(app).post('/api/auth/signup').send(credentials);
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, email: 'nobody@x.com' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(ErrorResponse.parse(wrongPassword.body).error.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns 401 for me without a cookie, and clears a garbage cookie', async () => {
    const app = testApp();
    const none = await request(app).get('/api/auth/me');
    expect(none.status).toBe(401);
    expect(ErrorResponse.parse(none.body).error.code).toBe('UNAUTHENTICATED');

    const garbage = await request(app).get('/api/auth/me').set('Cookie', 'session=garbage');
    expect(garbage.status).toBe(401);
    expect(sessionCookie(garbage)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('never returns the password hash', async () => {
    const agent = request.agent(testApp());
    const responses = [
      await agent.post('/api/auth/signup').send(credentials),
      await agent.post('/api/auth/login').send(credentials),
      await agent.get('/api/auth/me'),
    ];
    for (const res of responses) {
      expect(res.text).not.toContain('password_hash');
      expect(res.text).not.toContain('passwordHash');
      expect(res.text).not.toContain('$2');
    }
  });

  it('rejects invalid input with 400 VALIDATION_ERROR', async () => {
    const res = await request(testApp())
      .post('/api/auth/signup')
      .send({ email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(ErrorResponse.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('marks the cookie Secure only when COOKIE_SECURE says so', async () => {
    const secure = await request(testApp({ cookieSecure: true }))
      .post('/api/auth/signup')
      .send(credentials);
    expect(sessionCookie(secure)).toMatch(/Secure/);

    const plainHttp = await request(testApp({ nodeEnv: 'production', cookieSecure: false }))
      .post('/api/auth/login')
      .send(credentials);
    expect(sessionCookie(plainHttp)).not.toMatch(/Secure/);
  });

  it('rate-limits login per IP', async () => {
    const app = testApp({ authRateLimitPerMin: 3 });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await request(app).post('/api/auth/login').send(credentials);
      statuses.push(res.status);
      if (attempt === 3) expect(ErrorResponse.parse(res.body).error.code).toBe('RATE_LIMITED');
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
  });

  it('rate-limits login per account even when X-Forwarded-For changes', async () => {
    const app = testApp({ authRateLimitPerMin: 3 });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', `10.0.0.${attempt}`)
        .send({ ...credentials, email: ' A@X.com ' });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);

    const otherAccount = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '10.0.0.9')
      .send({ ...credentials, email: 'b@x.com' });
    expect(otherAccount.status).toBe(401);
  });

  it('rate-limits account deletion per user even when X-Forwarded-For changes', async () => {
    const app = testApp({ authRateLimitPerMin: 3 });
    const cookie = sessionCookie(await request(app).post('/api/auth/signup').send(credentials));
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await request(app)
        .delete('/api/auth/account')
        .set('Cookie', cookie)
        .set('X-Forwarded-For', `10.0.1.${attempt}`)
        .send({ password: 'wrong-password' });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    expect(await userCount('a@x.com')).toBe(1);
  });

  it('deletes the account only with the right password, and the old session dies', async () => {
    const app = testApp();
    const signup = await request(app).post('/api/auth/signup').send(credentials);
    const cookie = sessionCookie(signup);

    const wrong = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({ password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(ErrorResponse.parse(wrong.body).error.code).toBe('INVALID_CREDENTIALS');
    expect(await userCount('a@x.com')).toBe(1);

    const right = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({ password: credentials.password });
    expect(right.status).toBe(204);
    expect(sessionCookie(right)).toMatch(/Expires=Thu, 01 Jan 1970/);

    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send(credentials)).status).toBe(401);
    expect(await userCount('a@x.com')).toBe(0);
  });

  it('requires a session to delete an account', async () => {
    const res = await request(testApp()).delete('/api/auth/account').send({ password: 'x' });
    expect(res.status).toBe(401);
  });

  it('rejects a valid token once the user row is gone (A6)', async () => {
    const app = testApp();
    const signup = await request(app).post('/api/auth/signup').send(credentials);
    await pool.query('DELETE FROM users WHERE email = $1', [credentials.email]);
    const me = await request(app).get('/api/auth/me').set('Cookie', sessionCookie(signup));
    expect(me.status).toBe(401);
  });

  it("deleting an account removes all of that user's data and nobody else's (R6)", async () => {
    const app = testApp();
    const signup = await request(app).post('/api/auth/signup').send(credentials);
    const userA = AuthResponse.parse(signup.body).user.id;
    const userB = await insertUser('b@x.com');
    for (const owner of [userA, userB]) {
      const doc = await insertDocument(owner);
      const version = await insertVersion(owner, doc);
      await activate(doc, version);
      await insertChunk(owner, version);
      const turn = await insertTurn(owner);
      await insertCitation(turn, 1, owner, doc, version);
    }
    const before = await rowCountsFor(userB);

    const res = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', sessionCookie(signup))
      .send({ password: credentials.password });

    expect(res.status).toBe(204);
    expect(await rowCountsFor(userA)).toEqual({
      users: 0,
      documents: 0,
      document_versions: 0,
      chunks: 0,
      chat_turns: 0,
      citations: 0,
    });
    expect(await rowCountsFor(userB)).toEqual(before);
  });

  it('never logs the email or password (R2)', async () => {
    const logs = captureLogs();
    const agent = request.agent(testApp());
    await agent
      .post('/api/auth/signup')
      .send({ email: 'secret-person@x.com', password: 'TOPSECRET-pw' });
    await agent.get('/api/auth/me');
    logs.stop();
    const output = logs.lines.join('\n');
    expect(logs.lines.length).toBeGreaterThan(0);
    expect(output).not.toContain('secret-person');
    expect(output).not.toContain('TOPSECRET');
  });
});
