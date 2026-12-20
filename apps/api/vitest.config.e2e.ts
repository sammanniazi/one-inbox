import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Never the real database: the pool is lazy, so nothing connects to this address.
    env: { DATABASE_URL: 'postgres://test:test@localhost:1/test' },
  },
});
