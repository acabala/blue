import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Testcontainers startup + processing can be slow
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
