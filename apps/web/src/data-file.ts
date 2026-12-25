// Apart from shared.ts so that small pages stay small.

/**
 * The address of a data file every visitor may ask for. The files hold JSON but end in ".js": Cloudflare, in front of the
 * site, keeps copies by file ending, and never of ".json", so each visit would download them from GitHub Pages again
 * (100 GB a month is its limit). `v` is the data's own version, from the page, so a kept copy is never an old list.
 */
export function dataUrl(base: string, file: string): string {
  const v = typeof document === 'undefined' ? '' : (document.documentElement.dataset.v ?? '');
  return base + file + (v && `?v=${v}`);
}

/**
 * Asks for a file, and once more a moment later when the connection fails or the server is too busy. The wait differs
 * from visitor to visitor, so a crowd turned away together doesn't come back together.
 */
export async function fetchAgain(url: string, init: RequestInit = {}, ask: (url: string) => Promise<Response> = (u) => fetch(u, init)): Promise<Response> {
  const first = await ask(url).catch(() => null);
  if (first && first.status !== 429 && first.status < 500) return first;
  await new Promise((r) => setTimeout(r, 800 + Math.random() * 1_700));
  return fetch(url, init);
}
