import type { TestProject } from 'vitest/node';
import { buildFixtureSite, serve } from './fixture.ts';

/** Builds the fixture site once and serves it for every UI test file. */
export default async function setup(project: TestProject) {
  // `npm run check:fast` skips the browser tests, so it skips building their site too.
  if (process.env.SKIP_UI_SITE) return;
  const dir = await buildFixtureSite(undefined, { SITE_URL: 'https://jobs.example.org' });
  const { server, url } = await serve(dir);
  project.provide('base', url);
  return () => new Promise<void>((r) => server.close(() => r()));
}

declare module 'vitest' {
  export interface ProvidedContext {
    base: string;
  }
}
