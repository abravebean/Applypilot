import { tooPrivate } from '@applypilot/core/apply/remembered.ts';
import { sameForm } from './filler/steps.ts';
import { KEYS, type KV } from './store.ts';

/**
 * A copy of what the person sent, by job: every answer that was on the form when they pressed its Submit, kept on
 * their computer until they remove it. The pages of a long form are gathered first and count only once it is sent;
 * until then they are kept in session storage, which Chrome empties when it closes.
 */
export interface SentAnswer {
  /** The step, the question and which one of its name it is. */
  key: string;
  label: string;
  /** Empty when `hidden`. */
  value: string;
  /** Answered, but too private to write down (health, demographics, ID numbers). */
  hidden?: true;
}
export interface SentForm {
  id: string;
  url: string;
  title: string;
  company: string;
  /** When Submit was pressed last. */
  at: string;
  resume?: { name: string; made: boolean };
  answers: SentAnswer[];
}
/** What the page tells the background. A blank answer takes an earlier one away. */
export interface SentPage {
  url: string;
  final: boolean;
  title: string;
  company: string;
  resume?: { name: string; made: boolean } | undefined;
  answers: Array<{ key: string; label: string; value: string }>;
}

export const MOST_FORMS = 300;
const MOST_ANSWERS = 300;
const LONGEST = 10_000;
/** Of the 10 MB Chrome gives an extension. */
const MOST_CHARS = 3_000_000;

/** Ticking "I agree" is not private; what is agreed to may be. */
const PROMISE = /\b(certify|attest|acknowledg\w*|agree\w*|privacy|terms|consent|confirm|sign)\b/gi;
export const isPrivate = (label: string, value: string): boolean => tooPrivate(label.replace(PROMISE, ' '), value);

const text = (x: unknown, most: number) => (typeof x === 'string' ? x.trim().slice(0, most) : '');

function merged(old: SentForm | undefined, page: SentPage, now: Date): SentForm {
  const answers = new Map((old?.answers ?? []).map((a) => [a.key, a]));
  for (const a of page.answers.slice(0, MOST_ANSWERS)) {
    const [key, label, value] = [text(a?.key, 1000), text(a?.label, 1000), text(a?.value, LONGEST)];
    if (!key || !label) continue;
    if (!value) answers.delete(key);
    else if (answers.has(key) || answers.size < MOST_ANSWERS) answers.set(key, isPrivate(label, value) ? { key, label, value: '', hidden: true } : { key, label, value });
  }
  const resume = page.resume ? { name: text(page.resume.name, 200), made: page.resume.made === true } : old?.resume;
  return {
    id: old?.id ?? crypto.randomUUID(),
    url: page.url,
    title: old?.title || text(page.title, 200),
    company: old?.company || text(page.company, 120),
    at: now.toISOString(),
    ...(resume ? { resume } : {}),
    answers: [...answers.values()],
  };
}

const read = async (kv: KV, key: string): Promise<SentForm[]> => (await kv.get<SentForm[]>(key)) ?? [];
export const listSent = (kv: KV): Promise<SentForm[]> => read(kv, KEYS.sent);

/** Some addresses name no job, so the title must agree too, where both pages say it. */
const same = (page: SentPage) => (f: SentForm) => sameForm(f.url, page.url) && (/\d{3}/.test(page.url) || !f.title || !page.title || f.title === page.title);

/** Adds one page of answers. `drafts` holds forms not sent yet. */
export async function saveSent(kv: KV, drafts: KV, page: SentPage, now = new Date()): Promise<void> {
  const [sent, open] = [await listSent(kv), await read(drafts, KEYS.sent)];
  const draft = open.find(same(page));
  const before = sent.find(same(page));
  if (!page.final) {
    const next = merged(draft, page, now);
    return drafts.set(KEYS.sent, [next, ...open.filter((f) => f !== draft)].slice(0, 20));
  }
  // Submit pressed again, after the form asked for a fix: one copy, the last one.
  const next = merged(draft ? { ...draft, id: before?.id ?? draft.id } : before, page, now);
  if (!next.answers.length) return;
  const all = [next, ...sent.filter((f) => f !== before)].slice(0, MOST_FORMS);
  while (all.length > 1 && JSON.stringify(all).length > MOST_CHARS) all.pop();
  await kv.set(KEYS.sent, all);
  if (draft) await drafts.set(KEYS.sent, open.filter((f) => f !== draft));
}

/** After an update: an answer a newer rule calls private is taken out of the copies already kept. */
export async function hidePrivate(kv: KV): Promise<void> {
  const all = await listSent(kv);
  const shown = (a: SentAnswer) => !a.hidden && isPrivate(a.label, a.value);
  if (!all.some((f) => f.answers.some(shown))) return;
  await kv.set(KEYS.sent, all.map((f) => ({ ...f, answers: f.answers.map((a) => (shown(a) ? { key: a.key, label: a.label, value: '', hidden: true as const } : a)) })));
}

export async function removeSent(kv: KV, id: string): Promise<void> {
  await kv.set(KEYS.sent, (await listSent(kv)).filter((f) => f.id !== id));
}
