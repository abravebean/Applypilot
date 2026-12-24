import { sameApplication } from './filler/steps.ts';

/** An application the person pressed Fill on, in one tab. Kept only until Chrome closes, and used for an hour. */
export interface Following {
  /** The page filled last. */
  url: string;
  /** The resume went into an earlier page. */
  attached: boolean;
}
const KEY = 'following';
const HOUR = 3_600_000;
type Saved = Record<string, Following & { at: number }>;

const read = async (): Promise<Saved> => ((await chrome.storage.session.get(KEY))[KEY] as Saved | undefined) ?? {};

export async function follow(tab: number, f: Following): Promise<void> {
  await chrome.storage.session.set({ [KEY]: { ...(await read()), [tab]: { ...f, at: Date.now() } } });
}
export async function stopFollowing(tab: number): Promise<void> {
  const { [tab]: had, ...rest } = await read();
  if (had) await chrome.storage.session.set({ [KEY]: rest });
}
/** What is followed in this tab, if the page at `url` still belongs to it. */
export async function followed(tab: number, url?: string): Promise<Following | null> {
  const f = (await read())[tab];
  if (!f || Date.now() - f.at > HOUR || (url !== undefined && !sameApplication(f.url, url))) return null;
  return { url: f.url, attached: f.attached };
}
