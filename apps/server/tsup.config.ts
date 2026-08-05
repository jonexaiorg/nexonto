import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  outDir: 'dist',
  sourcemap: true,
  external: ['better-sqlite3', 'yaml', 'zod'],
  noExternal: ['@nexonto/domain', '@nexonto/contracts'],
});
