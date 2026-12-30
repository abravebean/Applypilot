/**
 * An employer often lists one posting many times: a city each, a shift each. One in eight jobs carries another job's text
 * word for word, and the texts are most of what GitHub Pages is given (a site of about 1 GB). So the text is kept whole
 * under one of them, and the others hold its start and that job's id (`textOf`). `wholeJob` puts it back.
 */
export interface MayShare {
  id: string;
  description?: string;
  /** The job whose file holds this one's whole text. */
  textOf?: string;
}

/** What a copy keeps: enough to read for a program that doesn't know `textOf` (older copies of the add-on for Claude). */
const START = 600;
/** A text not much longer than that stays whole: a second file to read isn't worth it. */
const WORTH = 1_000;
/** Auto-Apply-Bot learned `textOf` a day after the site did, and opens only jobs like these: theirs stay whole. */
const FOR_THE_BOT = /\b(?:qa|sdet|quality|test\w*|automation|support|analyst|implementation|integrations?|configuration|onboarding|release|accessibility|incident|defect|bug|triage)\b/i;

export type Texts = { id: string; board: string; title: string; description: string; firstSeen: string };

/** For each copy, the job that keeps the text: the one listed first, so that it changes as rarely as can be. `abroad` texts are cut shorter, so they share only among themselves. */
export function sameTexts(jobs: readonly Texts[], abroad: (id: string) => boolean): Map<string, string> {
  const boards = new Map<string, Map<string, Texts[]>>();
  for (const j of jobs) {
    if (j.description.length <= WORTH) continue;
    const key = `${abroad(j.id) ? 'x' : ''}|${j.board}`;
    let texts = boards.get(key);
    if (!texts) boards.set(key, (texts = new Map()));
    const same = texts.get(j.description);
    if (same) same.push(j);
    else texts.set(j.description, [j]);
  }
  const of = new Map<string, string>();
  for (const texts of boards.values())
    for (const same of texts.values()) {
      if (same.length < 2) continue;
      const first = same.reduce((a, b) => (b.firstSeen < a.firstSeen || (b.firstSeen === a.firstSeen && b.id < a.id) ? b : a));
      for (const j of same) if (j !== first && !FOR_THE_BOT.test(j.title)) of.set(j.id, first.id);
    }
  return of;
}

/** What a copy's file says of its text; `text` is the whole of it as the other job's file has it. */
export function startOf(text: string, textOf: string | undefined): { description: string; textOf?: string } {
  if (!textOf || text.length <= WORTH) return { description: text };
  const line = text.lastIndexOf('\n', START);
  const end = line > START / 2 ? line : Math.max(text.lastIndexOf(' ', START), START / 2);
  return { description: text.slice(0, end).trimEnd(), textOf };
}

/**
 * A job with its whole text. `read` finds a job in its file; with `fresh` it asks for the newest one, since the two files
 * can be from different days on their way here. When the other job is nowhere, the start is what there is.
 */
export async function wholeJob<T extends MayShare>(job: T | null, read: (id: string, fresh: boolean) => Promise<T | null>): Promise<T | null> {
  let mine = job;
  for (const fresh of [false, true]) {
    if (!mine?.textOf) return mine;
    const start = mine.description ?? '';
    const other = await read(mine.textOf, fresh).catch(() => null);
    if (other && !other.textOf && other.description?.startsWith(start)) {
      const { textOf: _, ...own } = mine;
      return { ...own, description: other.description } as T;
    }
    if (!fresh) mine = (await read(mine.id, true).catch(() => null)) ?? mine;
  }
  return mine;
}
