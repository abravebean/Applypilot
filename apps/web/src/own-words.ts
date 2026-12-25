/** What every company says of itself, read on all processors: apart from company.ts, which the browser uses too. */
import { inThreads } from '@applypilot/crawler/src/threads.ts';
import { aboutOf } from '@applypilot/core/ranking/about-company.ts';
import { peopleOf, type OwnWords } from './company.ts';

type Texts = ReadonlyArray<readonly [company: string, texts: readonly string[]]>;

/** Runs in a thread. */
export const readWords = (some: Texts): OwnWords[] => some.map(([name, texts]) => ({ about: aboutOf(name, texts), people: peopleOf(name, texts) }));

/** Companies read by a thread at a time, and the fewest worth starting threads for. */
const AT_ONCE = 500;
const MANY = 2_000;

export async function ownWords(textsOf: ReadonlyMap<string, readonly string[]>, many = MANY): Promise<Map<string, OwnWords>> {
  const all: Texts = [...textsOf];
  const part = (n: number) => all.slice(n * AT_ONCE, (n + 1) * AT_ONCE);
  const read = all.length < many ? readWords(all) : (await inThreads<Texts, OwnWords[]>(new URL('./own-words.worker.ts', import.meta.url), Math.ceil(all.length / AT_ONCE), part)).flat();
  return new Map(all.map(([name], i) => [name, read[i]!]));
}
