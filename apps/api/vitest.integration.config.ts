import { defineProject } from 'vitest/config';
import { testEnv } from './test/env.ts';

export default defineProject({
  test: {
    name: 'api-integration',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    env: testEnv(),
    globalSetup: ['./test/globalSetup.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
  },
});
