import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fill waits a moment after each answer: a form with many choices takes over the default second.
    expect: { poll: { timeout: 5000 } }, include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
});
