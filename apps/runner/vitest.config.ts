import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Browser tests run many Chromium pages at once; on a busy CI runner the defaults are too tight.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
});
