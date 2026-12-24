declare global {
  interface Window {
    askedEarly?: { url: string; answer: Promise<Response> };
  }
}

/** The answer early.ts, or the home page itself, already asked for, once; any other file, or a second look, is a new request. */
export function askedEarly(url: string): Promise<Response> {
  const early = window.askedEarly;
  delete window.askedEarly;
  return early?.url === url ? early.answer : fetch(url);
}
