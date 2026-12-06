import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    // Long simulation runs can take over 5 s on a busy home PC.
    testTimeout: 60_000,
  },
});
