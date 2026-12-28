/** Places we post, each with its own short address, so that we know which one brings people. Kept small: every page loads it. */
export const CHANNELS = { ig: 'Instagram', tt: 'TikTok' } as const;
export type Channel = keyof typeof CHANNELS;

/** The place whose link opened this page ("/ig/"), or null. */
export function channelOf(path: string): Channel | null {
  const last = path.replace(/\/(?:index\.html)?$/, '').split('/').pop() ?? '';
  return Object.hasOwn(CHANNELS, last) ? (last as Channel) : null;
}
