import { afterEach, describe, expect, it } from 'vitest';
import { logger, setLogSink } from './logger';

afterEach(() => {
  setLogSink(null);
});

describe('logger', () => {
  it('writes one JSON line with level, message and fields', () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    logger.warn('request', { requestId: 'r1', status: 404 });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'warn',
      msg: 'request',
      requestId: 'r1',
      status: 404,
    });
  });
});
