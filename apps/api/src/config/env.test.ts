import { describe, expect, it } from 'vitest';
import { ConfigError, parseEnv } from './env';

const SECRET_32 = 'x'.repeat(32);

const minimal = {
  DATABASE_URL: 'postgres://app:pw-value@localhost:5432/chat',
  JWT_SECRET: SECRET_32,
  LLM_API_KEY: 'llm-key-value',
  COOKIE_SECURE: 'false',
};

function captureError(source: Record<string, string | undefined>): ConfigError {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('names a missing JWT_SECRET without echoing any value', () => {
    const { JWT_SECRET, ...rest } = minimal;
    const error = captureError(rest);
    expect(error.message).toContain('JWT_SECRET');
    expect(error.message).not.toContain('pw-value');
    expect(error.message).not.toContain('llm-key-value');
  });

  it('rejects a 31-character JWT_SECRET and accepts 32', () => {
    expect(captureError({ ...minimal, JWT_SECRET: 'x'.repeat(31) }).variables).toEqual([
      'JWT_SECRET',
    ]);
    expect(parseEnv({ ...minimal, JWT_SECRET: SECRET_32 }).jwtSecret).toBe(SECRET_32);
  });

  it('does not echo an invalid value in the error', () => {
    const error = captureError({ ...minimal, JWT_SECRET: 'short-secret-value' });
    expect(error.message).not.toContain('short-secret-value');
  });

  it('allows a missing LLM_API_KEY only in test', () => {
    const { LLM_API_KEY, ...withoutKey } = minimal;
    const testEnv = {
      ...withoutKey,
      NODE_ENV: 'test',
      TEST_DATABASE_URL: 'postgres://app:pw@localhost:5432/chat_test',
    };
    expect(parseEnv(testEnv).llm.apiKey).toBeNull();
    expect(captureError({ ...withoutKey, NODE_ENV: 'production' }).variables).toEqual([
      'LLM_API_KEY',
    ]);
  });

  it('treats an empty value as missing', () => {
    expect(captureError({ ...minimal, LLM_API_KEY: '' }).variables).toEqual(['LLM_API_KEY']);
  });

  it('applies Groq and gpt-oss defaults and rejects a malformed LLM_BASE_URL', () => {
    const config = parseEnv(minimal);
    expect(config.llm.baseUrl).toBe('https://api.groq.com/openai/v1');
    expect(config.llm.answerModel).toBe('openai/gpt-oss-120b');
    expect(config.llm.summaryModel).toBe('openai/gpt-oss-20b');
    expect(captureError({ ...minimal, LLM_BASE_URL: 'not-a-url' }).variables).toEqual([
      'LLM_BASE_URL',
    ]);
  });

  it('applies defaults to a valid minimal env', () => {
    const config = parseEnv(minimal);
    expect(config.port).toBe(4000);
    expect(config.bcryptCost).toBe(12);
    expect(config.maxUploadMb).toBe(25);
    expect(config.maxDocumentsPerUser).toBe(20);
    expect(config.nodeEnv).toBe('development');
  });

  it('requires TEST_DATABASE_URL in test and uses it as the database', () => {
    expect(captureError({ ...minimal, NODE_ENV: 'test' }).variables).toEqual(['TEST_DATABASE_URL']);
    const testUrl = 'postgres://app:pw@localhost:5432/chat_test';
    expect(parseEnv({ ...minimal, NODE_ENV: 'test', TEST_DATABASE_URL: testUrl }).databaseUrl).toBe(
      testUrl,
    );
  });

  it('refuses a TEST_DATABASE_URL that is not a separate *_test database', () => {
    const test = { ...minimal, NODE_ENV: 'test' };
    expect(captureError({ ...test, TEST_DATABASE_URL: minimal.DATABASE_URL }).variables).toEqual([
      'TEST_DATABASE_URL',
    ]);
    expect(
      captureError({ ...test, TEST_DATABASE_URL: 'postgres://app:pw@localhost:5432/chat_dev' })
        .variables,
    ).toEqual(['TEST_DATABASE_URL']);
    expect(
      captureError({
        ...test,
        DATABASE_URL: 'postgres://app:pw@localhost:5432/chat_test',
        TEST_DATABASE_URL: 'postgres://app:pw@localhost:5432/chat_test',
      }).variables,
    ).toEqual(['TEST_DATABASE_URL']);
  });

  it('requires COOKIE_SECURE to be true or false', () => {
    const { COOKIE_SECURE, ...rest } = minimal;
    expect(captureError(rest).variables).toEqual(['COOKIE_SECURE']);
    expect(captureError({ ...minimal, COOKIE_SECURE: 'yes' }).variables).toEqual(['COOKIE_SECURE']);
    expect(parseEnv({ ...minimal, COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
    expect(parseEnv({ ...minimal, COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
  });

  it('rejects the .env.example JWT_SECRET placeholder', () => {
    expect(
      captureError({ ...minimal, JWT_SECRET: 'replace-with-at-least-32-random-characters' })
        .variables,
    ).toEqual(['JWT_SECRET']);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(captureError({ ...minimal, DATABASE_URL: 'mysql://x@localhost/db' }).variables).toEqual([
      'DATABASE_URL',
    ]);
  });

  it('returns a frozen config', () => {
    const config = parseEnv(minimal);
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.llm)).toBe(true);
    expect(Object.isFrozen(config.ingestion)).toBe(true);
  });

  it('applies the ingestion and LLM defaults from spec 05', () => {
    const config = parseEnv(minimal);
    expect(config.ingestion).toEqual({
      chunkTokens: 300,
      chunkOverlapTokens: 50,
      maxPdfPages: 300,
      queueMax: 20,
      summaryInputTokens: 4000,
    });
    expect(config.embedding.cacheDir).toBe('./.models');
    expect(config.llm.timeoutMs).toBe(30_000);
    expect(config.llm.reasoningEffort).toBeNull();
  });

  it('bounds CHUNK_TOKENS to 100-480', () => {
    const smallOverlap = { ...minimal, CHUNK_OVERLAP_TOKENS: '10' };
    expect(captureError({ ...smallOverlap, CHUNK_TOKENS: '99' }).variables).toEqual([
      'CHUNK_TOKENS',
    ]);
    expect(captureError({ ...minimal, CHUNK_TOKENS: '481' }).variables).toEqual(['CHUNK_TOKENS']);
    expect(parseEnv({ ...minimal, CHUNK_TOKENS: '480' }).ingestion.chunkTokens).toBe(480);
  });

  it('caps CHUNK_OVERLAP_TOKENS at half of CHUNK_TOKENS', () => {
    const tooBig = { ...minimal, CHUNK_TOKENS: '200', CHUNK_OVERLAP_TOKENS: '101' };
    expect(captureError(tooBig).variables).toEqual(['CHUNK_OVERLAP_TOKENS']);
    const atHalf = { ...minimal, CHUNK_TOKENS: '200', CHUNK_OVERLAP_TOKENS: '100' };
    expect(parseEnv(atHalf).ingestion.chunkOverlapTokens).toBe(100);
  });

  it('bounds SUMMARY_INPUT_TOKENS to 500-6000', () => {
    expect(captureError({ ...minimal, SUMMARY_INPUT_TOKENS: '499' }).variables).toEqual([
      'SUMMARY_INPUT_TOKENS',
    ]);
    expect(captureError({ ...minimal, SUMMARY_INPUT_TOKENS: '6001' }).variables).toEqual([
      'SUMMARY_INPUT_TOKENS',
    ]);
  });

  it('requires at least 1 for MAX_PDF_PAGES and INGEST_QUEUE_MAX', () => {
    expect(
      captureError({ ...minimal, MAX_PDF_PAGES: '0', INGEST_QUEUE_MAX: '0' }).variables,
    ).toEqual(['MAX_PDF_PAGES', 'INGEST_QUEUE_MAX']);
  });

  it('accepts only low, medium or high for LLM_REASONING_EFFORT', () => {
    expect(parseEnv({ ...minimal, LLM_REASONING_EFFORT: 'low' }).llm.reasoningEffort).toBe('low');
    expect(captureError({ ...minimal, LLM_REASONING_EFFORT: 'max' }).variables).toEqual([
      'LLM_REASONING_EFFORT',
    ]);
  });

  it('applies the RAG defaults from spec 06', () => {
    const config = parseEnv(minimal);
    expect(config.rag).toEqual({
      minScore: 0.58,
      topK: 8,
      vectorK: 20,
      keywordK: 20,
      contextTokens: 3000,
      historyTurns: 3,
    });
    expect(config.chatRateLimitPerMin).toBe(6);
    expect(Object.isFrozen(config.rag)).toBe(true);
  });

  it('bounds the RAG tunables', () => {
    expect(
      captureError({
        ...minimal,
        RETRIEVAL_MIN_SCORE: '1.01',
        TOP_K: '21',
        VECTOR_K: '4',
        KEYWORD_K: '101',
        CONTEXT_TOKENS: '499',
        HISTORY_TURNS: '11',
        CHAT_RATE_LIMIT_PER_MIN: '0',
      }).variables,
    ).toEqual([
      'RETRIEVAL_MIN_SCORE',
      'TOP_K',
      'VECTOR_K',
      'KEYWORD_K',
      'CONTEXT_TOKENS',
      'HISTORY_TURNS',
      'CHAT_RATE_LIMIT_PER_MIN',
    ]);
  });

  it('accepts HISTORY_TURNS=0 (rewriting off) and a fractional RETRIEVAL_MIN_SCORE', () => {
    const config = parseEnv({ ...minimal, HISTORY_TURNS: '0', RETRIEVAL_MIN_SCORE: '0.47' });
    expect(config.rag.historyTurns).toBe(0);
    expect(config.rag.minScore).toBe(0.47);
  });
});
