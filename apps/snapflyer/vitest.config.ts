import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Same @core/* source alias the app and tsconfig use.
const core = fileURLToPath(new URL('../../packages/core/', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^@core\//, replacement: core }]
  },
  test: {
    name: 'snapflyer',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.{test,spec}.ts'],
    exclude: ['node_modules', 'dist']
  }
});
