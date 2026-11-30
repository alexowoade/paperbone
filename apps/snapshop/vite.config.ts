import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    assetsInlineLimit: 1000
  },
  server: {
    port: 3001,
    open: true
  }
});
