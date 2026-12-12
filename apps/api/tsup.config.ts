import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { server: 'src/server.ts', migrate: 'src/db/migrateCli.ts' },
  format: ['esm'],
  target: 'node26',
  platform: 'node',
  noExternal: ['@chat/shared'],
  clean: true,
  sourcemap: true,
});
