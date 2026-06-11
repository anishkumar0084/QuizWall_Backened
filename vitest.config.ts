import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    setupFiles: ['./tests/setupVitest.ts'],
    globalTeardown: './tests/globalTeardown.ts',
    include: ['tests/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/scripts/**', 'src/server.ts'],
    },
    pool: 'forks',
    maxConcurrency: 2,
  },
});
