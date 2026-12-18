import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The integration tests share one database, so files take turns.
    fileParallelism: false,
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/helpers/env.ts'],
    globalSetup: ['tests/helpers/global-setup.ts'],
  },
});
