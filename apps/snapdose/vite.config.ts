import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The app consumes the core engine as source via the @core/* alias rather than
// a built package, so Vite needs the same mapping tsconfig.json declares.
const core = fileURLToPath(new URL('../../packages/core/', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@core\//, replacement: core }]
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    assetsInlineLimit: 1000
  },
  server: {
    // The vision worker allows this exact origin (http://localhost:3003), so the port must not drift.
    port: 3003,
    strictPort: true,
    open: true
  }
});