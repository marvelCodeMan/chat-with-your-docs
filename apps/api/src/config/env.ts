import { z } from 'zod';

export const DEFAULT_EMBEDDING_CACHE_DIR = './.models';

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });

const databaseName = (url: string): string => decodeURIComponent(new URL(url).pathname.slice(1));

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: postgresUrl,
    TEST_DATABASE_URL: postgresUrl.optional(),
    JWT_SECRET: z
      .string()
      .min(32)
      .refine((secret) => !secret.startsWith('replace-with')),
    COOKIE_SECURE: z.enum(['true', 'false']),
    LLM_API_KEY: z.string().min(1).optional(),
    LLM_BASE_URL: z.url({ protocol: /^https?$/ }).default('https://api.groq.com/openai/v1'),
    LLM_ANSWER_MODEL: z.string().min(1).default('openai/gpt-oss-120b'),
    LLM_SUMMARY_MODEL: z.string().min(1).default('openai/gpt-oss-20b'),
    BCRYPT_COST: z.coerce.number().int().min(4).max(14).default(12),
    AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(10),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).default(25),
    MAX_DOCUMENTS_PER_USER: z.coerce.number().int().min(1).default(20),
    CHUNK_TOKENS: z.coerce.number().int().min(100).max(480).default(300),
    CHUNK_OVERLAP_TOKENS: z.coerce.number().int().min(0).default(50),
    MAX_PDF_PAGES: z.coerce.number().int().min(1).default(300),
    INGEST_QUEUE_MAX: z.coerce.number().int().min(1).default(20),
    SUMMARY_INPUT_TOKENS: z.coerce.number().int().min(500).max(6000).default(4000),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(1).default(30_000),
    LLM_REASONING_EFFORT: z.enum(['low', 'medium', 'high']).optional(),
    EMBEDDING_CACHE_DIR: z.string().min(1).default(DEFAULT_EMBEDDING_CACHE_DIR),
    RETRIEVAL_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.58),
    TOP_K: z.coerce.number().int().min(1).max(20).default(8),
    VECTOR_K: z.coerce.number().int().min(5).max(100).default(20),
    KEYWORD_K: z.coerce.number().int().min(5).max(100).default(20),
    CONTEXT_TOKENS: z.coerce.number().int().min(500).max(6000).default(3000),
    HISTORY_TURNS: z.coerce.number().int().min(0).max(10).default(3),
    CHAT_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(6),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'test' && env.TEST_DATABASE_URL === undefined) {
      ctx.addIssue({ code: 'custom', path: ['TEST_DATABASE_URL'], message: 'required in test' });
    }
    if (
      env.NODE_ENV === 'test' &&
      env.TEST_DATABASE_URL !== undefined &&
      (env.TEST_DATABASE_URL === env.DATABASE_URL ||
        !databaseName(env.TEST_DATABASE_URL).endsWith('_test'))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['TEST_DATABASE_URL'],
        message: 'must name a separate database ending in _test',
      });
    }
    if (env.NODE_ENV !== 'test' && env.LLM_API_KEY === undefined) {
      ctx.addIssue({ code: 'custom', path: ['LLM_API_KEY'], message: 'required outside test' });
    }
    if (env.CHUNK_OVERLAP_TOKENS > env.CHUNK_TOKENS / 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['CHUNK_OVERLAP_TOKENS'],
        message: 'over half a chunk',
      });
    }
  });

export type Config = Readonly<{
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  cookieSecure: boolean;
  bcryptCost: number;
  authRateLimitPerMin: number;
  maxUploadMb: number;
  maxDocumentsPerUser: number;
  llm: Readonly<{
    apiKey: string | null;
    baseUrl: string;
    answerModel: string;
    summaryModel: string;
    timeoutMs: number;
    reasoningEffort: 'low' | 'medium' | 'high' | null;
  }>;
  ingestion: Readonly<{
    chunkTokens: number;
    chunkOverlapTokens: number;
    maxPdfPages: number;
    queueMax: number;
    summaryInputTokens: number;
  }>;
  embedding: Readonly<{ cacheDir: string }>;
  rag: Readonly<{
    minScore: number;
    topK: number;
    vectorK: number;
    keywordK: number;
    contextTokens: number;
    historyTurns: number;
  }>;
  chatRateLimitPerMin: number;
}>;

export class ConfigError extends Error {
  constructor(readonly variables: string[]) {
    super(`Invalid or missing environment variables: ${variables.join(', ')}`);
    this.name = 'ConfigError';
  }
}

export function parseEnv(source: Record<string, string | undefined>): Config {
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = EnvSchema.safeParse(present);
  if (!result.success) {
    const names = new Set(result.error.issues.map((issue) => String(issue.path[0] ?? 'unknown')));
    throw new ConfigError([...names]);
  }
  const env = result.data;
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    port: env.API_PORT,
    databaseUrl: env.NODE_ENV === 'test' ? (env.TEST_DATABASE_URL ?? '') : env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    cookieSecure: env.COOKIE_SECURE === 'true',
    bcryptCost: env.BCRYPT_COST,
    authRateLimitPerMin: env.AUTH_RATE_LIMIT_PER_MIN,
    maxUploadMb: env.MAX_UPLOAD_MB,
    maxDocumentsPerUser: env.MAX_DOCUMENTS_PER_USER,
    llm: Object.freeze({
      apiKey: env.LLM_API_KEY ?? null,
      baseUrl: env.LLM_BASE_URL,
      answerModel: env.LLM_ANSWER_MODEL,
      summaryModel: env.LLM_SUMMARY_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS,
      reasoningEffort: env.LLM_REASONING_EFFORT ?? null,
    }),
    ingestion: Object.freeze({
      chunkTokens: env.CHUNK_TOKENS,
      chunkOverlapTokens: env.CHUNK_OVERLAP_TOKENS,
      maxPdfPages: env.MAX_PDF_PAGES,
      queueMax: env.INGEST_QUEUE_MAX,
      summaryInputTokens: env.SUMMARY_INPUT_TOKENS,
    }),
    embedding: Object.freeze({ cacheDir: env.EMBEDDING_CACHE_DIR }),
    rag: Object.freeze({
      minScore: env.RETRIEVAL_MIN_SCORE,
      topK: env.TOP_K,
      vectorK: env.VECTOR_K,
      keywordK: env.KEYWORD_K,
      contextTokens: env.CONTEXT_TOKENS,
      historyTurns: env.HISTORY_TURNS,
    }),
    chatRateLimitPerMin: env.CHAT_RATE_LIMIT_PER_MIN,
  });
}
