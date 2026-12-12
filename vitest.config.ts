import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/shared',
      'apps/web',
      'apps/api/vitest.unit.config.ts',
      'apps/api/vitest.integration.config.ts',
    ],
  },
});
