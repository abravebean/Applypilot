/**
 * Development only (built with `node build.mjs --watch`): reloads the unpacked extension when a new build
 * lands, so code changes show up without clicking reload on chrome://extensions. An unpacked extension
 * reads its files from disk, so a new dist/build-id.json is visible to it right away.
 *
 * In production builds __DEV__ is false, so none of this ever runs and the store version never polls.
 */
declare const __DEV__: boolean;

export const DEV = typeof __DEV__ !== 'undefined' && __DEV__;

async function buildId(): Promise<number | null> {
  try {
    const r = await fetch(chrome.runtime.getURL('build-id.json'), { cache: 'no-store' });
    return ((await r.json()) as { id: number }).id;
  } catch {
    return null; // mid-rebuild: try again next tick
  }
}

/** Polls every `ms` and reloads the extension when the build changes. Returns a stop function. */
export function watchForNewBuild(ms = 1000): () => void {
  if (!DEV) return () => {};
  let first: number | null = null;
  const timer = setInterval(async () => {
    const id = await buildId();
    if (id === null) return;
    if (first === null) first = id;
    else if (id !== first) {
      clearInterval(timer);
      chrome.runtime.reload();
    }
  }, ms);
  return () => clearInterval(timer);
}
