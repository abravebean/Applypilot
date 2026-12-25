import { tooPrivate } from '@applypilot/core/apply/remembered.ts';
import { sameForm } from './filler/steps.ts';
import { KEYS, type KV } from './store.ts';

/**
 * "Saves your place": what the person typed on a form after pressing Fill, so a page that closes or crashes can be put
 * back. Kept on this computer for two weeks, for that one application, and dropped when they record it as submitted.
 */
interface Place {
  url: string;
  at: string;
  /** By question, as content/place.ts names them. */
  answers: Record<string, string>;
}
const DAYS = 14;
const MOST_FORMS = 30;
const MOST_ANSWERS = 200;
const LONGEST = 5000;

async function fresh(kv: KV, now: Date): Promise<Place[]> {
  const since = new Date(now.getTime() - DAYS * 86_400_000).toISOString();
  return ((await kv.get<Place[]>(KEYS.places)) ?? []).filter((p) => p.at > since);
}

export async function placeFor(kv: KV, url: string, now = new Date()): Promise<Record<string, string> | null> {
  return (await fresh(kv, now)).find((p) => sameForm(p.url, url))?.answers ?? null;
}

/** Adds answers to a form's place. Null: they emptied that box. */
export async function savePlace(kv: KV, url: string, answers: Record<string, unknown>, now = new Date()): Promise<void> {
  const all = await fresh(kv, now);
  const old = all.find((p) => sameForm(p.url, url));
  const next: Record<string, string> = { ...old?.answers };
  for (const [key, value] of Object.entries(answers)) {
    if (value === null) delete next[key];
    else if (typeof value === 'string' && value.length <= LONGEST && !tooPrivate(key, value) && (key in next || Object.keys(next).length < MOST_ANSWERS)) next[key] = value;
  }
  const rest = all.filter((p) => p !== old);
  await kv.set(KEYS.places, [...(Object.keys(next).length ? [{ url, at: now.toISOString(), answers: next }] : []), ...rest].slice(0, MOST_FORMS));
}

/** After an update: drops what a newer rule calls private, and forms past their two weeks. */
export async function tidyPlaces(kv: KV, now = new Date()): Promise<void> {
  if (!(await kv.get(KEYS.places))) return;
  const all = (await fresh(kv, now)).map((p) => ({ ...p, answers: Object.fromEntries(Object.entries(p.answers).filter(([k, v]) => !tooPrivate(k, v))) }));
  await kv.set(KEYS.places, all.filter((p) => Object.keys(p.answers).length));
}

export async function dropPlace(kv: KV, url: string, now = new Date()): Promise<void> {
  await kv.set(KEYS.places, (await fresh(kv, now)).filter((p) => !sameForm(p.url, url)));
}
