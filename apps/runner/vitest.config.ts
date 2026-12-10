import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Browser tests run many Chromium pages at once; on a busy CI runner the defaults are too tight.
  // APPLYPILOT_WAIT_SCALE shortens the engine's long "wait for a slow real page" timeouts against local mock forms
  // (a mock that never confirms would otherwise cost 20 real seconds). Real runs leave it unset.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, env: { APPLYPILOT_WAIT_SCALE: '0.2' } },
});
