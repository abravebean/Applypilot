import { defineConfig } from 'vitest/config';

/** The live-site check: LIVE_URL=https://… npx vitest run -c vitest.live.config.ts (CI runs it after each deploy). */
export default defineConfig({
  test: { include: ['tests/live/**/*.test.ts'], testTimeout: 150_000, hookTimeout: 60_000, fileParallelism: false, retry: 1 },
});
