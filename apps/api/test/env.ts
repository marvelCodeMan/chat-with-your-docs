import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));

export function readEnvFile(): Record<string, string> {
  if (!existsSync(envFile)) return {};
  return Object.fromEntries(
    Object.entries(parseEnv(readFileSync(envFile, 'utf8'))).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

export function testEnv(): Record<string, string> {
  return {
    ...readEnvFile(),
    NODE_ENV: 'test',
    JWT_SECRET: 'test-only-jwt-secret-never-used-outside-tests',
    BCRYPT_COST: '4',
    COOKIE_SECURE: 'false',
  };
}
