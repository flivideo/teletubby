import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// The opt-in suite (AUD-02): tests that read files on one Mac, outside this repo. Never part of `npm test` or CI.
// Not sealed on purpose: they read the real home. They only read; nothing here writes.
export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@core': resolve('src/core'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['test-this-mac/**/*.test.ts'],
  },
});
