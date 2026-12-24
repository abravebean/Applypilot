/**
 * Saved jobs on their way from a phone to a computer, inside a link. The job ids sit after the "#", a part of the
 * address browsers never send to a server, and nothing else is in it: no notes, no resume, no name.
 */
const ID = /^[0-9a-z]{6,20}$/;
/** Keeps the link short enough for any message app (about 2,200 characters). */
export const HANDOFF_MOST = 200;

const valid = (ids: readonly string[]) => [...new Set(ids)].filter((id) => ID.test(id)).slice(0, HANDOFF_MOST);

/** The part of the link after the page's address, or '' when there is nothing to send. */
export function handoffHash(ids: readonly string[]): string {
  const ok = valid(ids);
  return ok.length ? `#jobs=${ok.join('-')}` : '';
}

/** The job ids in such a link; none for any other address. */
export const readHandoff = (hash: string): string[] => (hash.startsWith('#jobs=') ? valid(hash.slice(6).split('-')) : []);
