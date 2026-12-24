import { sameApplication } from './filler/steps.ts';

/**
 * Going through saved jobs one after another. The website's job page says which jobs come next (their public ids,
 * nothing else); after "I submitted it, next job" on a form, the next one's form opens in that tab and is filled when
 * it comes on screen. Kept only until Chrome closes.
 */
const QUEUE = 'queue';
const ARRIVING = 'arriving';
const ID = /^[0-9a-z]{6,20}$/;
/** A list started this long ago is over. */
const DAY_PART = 12 * 3_600_000;
/** A form is filled by itself only if it shows up this soon after it was opened. */
const SOON = 10 * 60_000;

interface Queue {
  ids: string[];
  at: number;
}
type Arriving = Record<string, { url: string; at: number }>;

const session = () => chrome.storage.session;

/** The jobs after the one just opened. An empty list ends it. */
export async function setQueue(ids: readonly unknown[], now = Date.now()): Promise<void> {
  const clean = [...new Set(ids.filter((id): id is string => typeof id === 'string' && ID.test(id)))].slice(0, 50);
  if (clean.length) await session().set({ [QUEUE]: { ids: clean, at: now } satisfies Queue });
  else await session().remove(QUEUE);
}

async function queue(now: number): Promise<string[]> {
  const q = (await session().get(QUEUE))[QUEUE] as Queue | undefined;
  return q && now - q.at < DAY_PART && Array.isArray(q.ids) ? q.ids : [];
}
export const queueLength = async (now = Date.now()): Promise<number> => (await queue(now)).length;

/** Takes the next job off the list. */
export async function nextInQueue(now = Date.now()): Promise<string | null> {
  const [id, ...rest] = await queue(now);
  if (id === undefined) return null;
  await setQueue(rest, now);
  return id;
}

/** "Next job" sent this tab to a form. */
export async function expectForm(tab: number, url: string, now = Date.now()): Promise<void> {
  const all = ((await session().get(ARRIVING))[ARRIVING] as Arriving | undefined) ?? {};
  await session().set({ [ARRIVING]: { ...all, [tab]: { url, at: now } } });
}
/** Whether the form now open in this tab is the one "Next job" sent it to. True once only. */
export async function formArrived(tab: number, url: string, now = Date.now()): Promise<boolean> {
  const all = ((await session().get(ARRIVING))[ARRIVING] as Arriving | undefined) ?? {};
  const a = all[tab];
  if (!a) return false;
  const fresh = now - a.at < SOON;
  if (fresh && !sameApplication(a.url, url)) return false; // a frame, or a page on the way
  const { [tab]: _, ...rest } = all;
  await session().set({ [ARRIVING]: rest });
  return fresh;
}
export async function forgetTab(tab: number): Promise<void> {
  const all = ((await session().get(ARRIVING))[ARRIVING] as Arriving | undefined) ?? {};
  if (!(tab in all)) return;
  const { [tab]: _, ...rest } = all;
  await session().set({ [ARRIVING]: rest });
}
