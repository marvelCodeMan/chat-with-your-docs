import { ErrorResponse, HealthResponse } from '@chat/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../src/lib/appError';
import { captureLogs } from './helpers/captureLogs';
import { testApp } from './helpers/testApp';

const app = testApp(
  {},
  {
    mountExtra: (api) => {
      api.get('/boom', () => {
        throw new Error('secret-detail');
      });
      api.get('/teapot', () => {
        throw new AppError(404, 'NOT_FOUND', 'No such thing');
      });
      api.post('/echo', (req, res) => {
        res.json(z.object({ email: z.string() }).parse(req.body));
      });
    },
  },
);

describe('app skeleton', () => {
  it('GET /api/health reports the database as ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(HealthResponse.parse(res.body)).toEqual({ status: 'ok', db: 'ok' });
  });

  it('unknown API routes return 404 NOT_FOUND', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('an unexpected error returns a generic 500 and never leaks its message', async () => {
    const logs = captureLogs();
    const res = await request(app).get('/api/boom');
    logs.stop();
    expect(res.status).toBe(500);
    expect(ErrorResponse.parse(res.body).error.code).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('secret-detail');
    expect(logs.lines.join('\n')).not.toContain('secret-detail');
    const logged = logs.lines
      .map((line) => JSON.parse(line))
      .find((l) => l.msg === 'unhandled error');
    expect(logged).toMatchObject({ requestId: res.headers['x-request-id'], errorClass: 'Error' });
  });

  it('an AppError keeps its status, code and message', async () => {
    const res = await request(app).get('/api/teapot');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No such thing' } });
  });

  it('malformed JSON returns 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(ErrorResponse.parse(res.body).error.code).toBe('INVALID_JSON');
  });

  it('a body over 100kb returns 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app)
      .post('/api/echo')
      .send({ email: 'x'.repeat(110_000) });
    expect(res.status).toBe(413);
    expect(ErrorResponse.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('a zod failure returns 400 VALIDATION_ERROR naming fields, not values', async () => {
    const res = await request(app).post('/api/echo').send({ email: 98765 });
    expect(res.status).toBe(400);
    const { error } = ErrorResponse.parse(res.body);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toContain('email');
    expect(error.message).not.toContain('98765');
  });

  it('sets helmet security headers and a request id', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
