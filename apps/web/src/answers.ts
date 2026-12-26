/**
 * The answers application forms keep asking for, typed once by the person and copied with one tap (My answers page,
 * and the apply kit on a job page). Contact lines come from their own resume; everything else is what they typed.
 * An empty answer is never shown in the kit, and nothing is ever filled in for them.
 */
export interface SavedAnswer {
  q: string;
  a: string;
}

export const MAX_ANSWERS = 60;
export const MAX_QUESTION_LENGTH = 200;
export const MAX_ANSWER_LENGTH = 2000;

/** Questions most forms ask, offered blank. `hint` shows the kind of answer, never one to accept by mistake. */
export const COMMON_QUESTIONS: ReadonlyArray<{ q: string; hint: string }> = [
  { q: 'Home address', hint: 'Street, city, state, ZIP' },
  { q: 'Can you legally work in the US?', hint: 'Yes or no' },
  { q: 'Do you need visa sponsorship?', hint: 'Yes or no, now or later' },
  { q: 'When can you start?', hint: 'A date, or how much notice you give' },
  { q: 'Pay you want', hint: 'Per hour or per year' },
  { q: 'Days and shifts you can work', hint: 'Weekdays, nights, weekends…' },
  { q: 'References', hint: 'Name, job, phone and email of people who said yes' },
  { q: 'Tell us about yourself', hint: 'Two or three sentences' },
];

const key = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const sameQuestion = (a: string, b: string) => key(a) === key(b);

/** What the browser had stored (or a backup file held), checked: anything broken, empty or repeated is dropped. */
export function readAnswers(raw: unknown): SavedAnswer[] {
  const out: SavedAnswer[] = [];
  for (const x of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const { q, a } = (x ?? {}) as { q?: unknown; a?: unknown };
    if (typeof q !== 'string' || typeof a !== 'string' || !key(q) || !a.trim()) continue;
    if (out.some((o) => sameQuestion(o.q, q))) continue;
    out.push({ q: q.trim().slice(0, MAX_QUESTION_LENGTH), a: a.trim().slice(0, MAX_ANSWER_LENGTH) });
  }
  return out.slice(0, MAX_ANSWERS);
}

/** The answer to one question set, changed, or (left empty) taken away. The others keep their order. */
export function withAnswer(list: readonly SavedAnswer[], q: string, a: string): SavedAnswer[] {
  const at = list.findIndex((x) => sameQuestion(x.q, q));
  const next = [...list];
  if (at >= 0) next[at] = { q: next[at]!.q, a };
  else next.push({ q, a });
  return readAnswers(next);
}

interface Contact {
  name: string;
  location: string;
  phone: string;
  email: string;
  linkedin?: string | undefined;
  github?: string | undefined;
  website?: string | undefined;
}
/** The contact lines on the resume, as written there; lines it doesn't have are left out. */
export function contactAnswers(c: Contact | undefined): SavedAnswer[] {
  if (!c) return [];
  const rows: Array<[string, string | undefined]> = [['Name', c.name], ['Email', c.email], ['Phone', c.phone], ['City', c.location], ['LinkedIn', c.linkedin], ['GitHub', c.github], ['Website', c.website]];
  return rows.flatMap(([q, a]) => (a?.trim() ? [{ q, a: a.trim() }] : []));
}
