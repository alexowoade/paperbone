import { defineConfig } from 'vitest/config';

// The worker runs on Cloudflare's runtime; Node 18+ has the same fetch, Request,
// Response, FormData and Blob globals, so its tests run in the node environment.
export default defineConfig({
  test: {
    name: 'worker',
    environment: 'node',
    include: ['*.test.ts'],
  },
});
