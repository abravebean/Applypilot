import { defineConfig } from 'vitest/config';

const shared = { testTimeout: 45_000, hookTimeout: 60_000, retry: process.env.CI ? 1 : 0 };

export default defineConfig({
  test: {
    projects: [
      // Rules, parsing, escaping: no browser, no site build.
      { test: { ...shared, name: 'unit', include: ['tests/*.test.ts', 'tests/bugs/*.test.ts'], exclude: ['tests/e2e.test.ts'] } },
      // Real browser against a site built from fixture postings (tests/ui/global-setup.ts builds it once).
      // The live check (tests/live) runs only against the deployed site: vitest.live.config.ts.
      { test: { ...shared, name: 'ui', include: ['tests/ui/**/*.test.ts', 'tests/e2e.test.ts'], globalSetup: ['tests/ui/global-setup.ts'], maxWorkers: 3, sequence: { groupOrder: 1 } } },
    ],
  },
});
