import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Apps consume the core engine as source via the @core/* alias rather than a
// built package, so Vite needs the same mapping tsconfig.json declares.
const core = fileURLToPath(new URL('../../packages/core/', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@core\//, replacement: core }]
  },
  build: {
    outDir: 'dist',
    sourcemap: true
  },
  server: {
    port: 3000,
    open: true
  }
});
