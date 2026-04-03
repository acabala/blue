import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Integration tests each spin up a Docker container — run files one at a time
    // to avoid hitting the process exit-listener limit and wasting Docker resources.
    fileParallelism: false,
  },
});
