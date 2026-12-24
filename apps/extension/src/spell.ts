import nspell from 'nspell';
import { findTypos, type Typo } from '@applypilot/core/apply/spelling.ts';

/**
 * The spelling check of the form filler, in the extension itself: its word list (US English, dist/spell/) is a file of
 * the extension, so what the person wrote is sent nowhere and kept nowhere.
 */
type List = { speller: ReturnType<typeof nspell>; job: Set<string> };
let list: Promise<List> | null = null;

const file = async (name: string): Promise<string> => (await fetch(chrome.runtime.getURL(`spell/${name}`))).text();
/** Read when first needed, and kept while Chrome keeps the extension awake. */
const words = (): Promise<List> =>
  (list ??= Promise.all([file('en.aff'), file('en.dic'), file('job-words.txt')]).then(
    ([aff, dic, job]) => ({ speller: nspell(aff, dic), job: new Set(job.split(/\s+/).filter(Boolean)) }),
    (e: unknown) => {
      list = null;
      throw e;
    },
  ));

/** `own` is the person's resume: its words are theirs, and right. */
export async function checkSpelling(texts: string[], own: string): Promise<Typo[][]> {
  const { speller, job } = await words();
  const theirs = new Set(own.replace(/\\[a-z"]/g, ' ').toLowerCase().match(/[\p{L}'’]+/gu) ?? []);
  return texts.map((t) => findTypos(t, speller, (w) => job.has(w.toLowerCase()) || theirs.has(w.toLowerCase())));
}
