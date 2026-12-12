import { defineConfig } from 'vitest/config';
import { evalEnv } from './eval/env.ts';

export default defineConfig({
  test: {
    name: 'api-eval',
    include: ['eval/**/*.eval.ts'],
    environment: 'node',
    env: evalEnv(),
    globalSetup: ['./eval/globalSetup.ts'],
    setupFiles: ['./eval/setup.ts'],
    fileParallelism: false,
    silent: false,
    testTimeout: 60 * 60_000,
    hookTimeout: 60_000,
  },
});
