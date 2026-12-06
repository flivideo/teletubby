import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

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
    testTimeout: 10000,
    hookTimeout: 10000,
    include: ['test/**/*.test.ts'],
    // AS-13a: HOME is a temp folder and the event / trace addresses are off (test/seal-*.ts; test/seal.test.ts).
    globalSetup: ['test/seal-global.ts'],
    setupFiles: ['test/seal-setup.ts'],
  },
});
