import type { Page, Request } from 'playwright';

/**
 * Some forms (Ashby) save each answer to their server as it is typed, and ignore Submit, without a word, while a save
 * is on its way. A press then looks like a send with no confirmation, so the runner waits for the saves first.
 */
export interface Saves {
  /** Waits until nothing was being sent for `quiet` ms, `most` ms at most. False when the site itself is still saving then. */
  settled(quiet: number, most: number): Promise<boolean>;
}

const site = (url: string): string => {
  try {
    return new URL(url).hostname.split('.').slice(-2).join('.');
  } catch {
    return '';
  }
};

/** Call it before the first field is filled. It only listens. */
export function watchSaves(page: Page): Saves {
  const open = new Set<Request>();
  let last = Date.now();
  page.on('request', (r) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(r.method()) || !['fetch', 'xhr'].includes(r.resourceType())) return;
    open.add(r);
    last = Date.now();
  });
  const done = (r: Request) => {
    if (open.delete(r)) last = Date.now();
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  return {
    async settled(quiet, most) {
      const until = Date.now() + most;
      while (Date.now() < until) {
        if (!open.size && Date.now() - last >= quiet) return true;
        await page.waitForTimeout(50);
      }
      // A visit counter that never answers is no reason to stop; the form's own server is.
      return ![...open].some((r) => site(r.url()) === site(page.url()));
    },
  };
}
