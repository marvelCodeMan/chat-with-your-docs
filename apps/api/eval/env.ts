import { readEnvFile } from '../test/env.ts';

export const EVAL_DATABASE = 'chat_eval';

export function evalDatabaseUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${EVAL_DATABASE}`;
  return url.toString();
}

// The evaluation runs the real app modules against its own database, derived from DATABASE_URL in
// .env, so the dev database is never touched.
export function evalEnv(): Record<string, string> {
  const file = readEnvFile();
  if (!file.DATABASE_URL) throw new Error('Set DATABASE_URL in .env to run the evaluation.');
  return {
    ...file,
    NODE_ENV: 'development',
    DATABASE_URL: evalDatabaseUrl(file.DATABASE_URL),
    JWT_SECRET: 'eval-only-jwt-secret-never-used-by-a-server',
    COOKIE_SECURE: 'false',
  };
}
