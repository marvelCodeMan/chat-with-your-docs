import { defineProject } from 'vitest/config';
import { testEnv } from './test/env.ts';

export default defineProject({
  test: {
    name: 'api-unit',
    include: ['src/**/*.test.ts', 'eval/**/*.test.ts'],
    environment: 'node',
    env: testEnv(),
  },
});
