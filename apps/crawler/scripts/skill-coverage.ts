/**
 * Skills coverage report: how much of each field's postings the skill dictionary reads, measured on a crawl
 * state (public postings only). It reads local files and prints a report; it writes nothing and contacts no one.
 *
 *   node apps/crawler/scripts/skill-coverage.ts --state <crawl-state> [--today yyyy-mm-dd] [--terms 40] [--min 3] [--field healthcare]
 *
 * Per field: how many postings name at least one and at least three known skills, the skills found most often
 * (a wrong match shows up here as a skill that is far too common), and the words postings in that field use most
 * that the dictionary does not know yet, counted by how many different companies use them, so one employer's own
 * jargon doesn't rank.
 *
 * Then, to judge whether what it finds is right: for the most common skills, two postings' own words around
 * each (read these: a skill found in the wrong sense shows at once), and the keyword-scan terms that are not
 * dictionary skills (pay, places and other junk would surface here).
 */
import { gzipSync } from 'node:zlib';
import { extractTerms } from '@applypilot/core/ranking/recruiter-scan.ts';
import { postingSkills } from '@applypilot/core/ranking/score.ts';
import { askLines } from '@applypilot/core/ranking/sections.ts';
import { currentSkillNames, findSkills, SKILL_KIND, skillMentions } from '@applypilot/core/ranking/skills.ts';
import { countryOf, FIELD_LABELS, fieldOf } from '../src/classify.ts';
import { cleanLocation } from '../src/crawl.ts';
import { FileStore, liveJobs } from '../src/store.ts';
import type { Field, IndexedJob } from '../src/types.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const stateDir = flag('state');
if (!stateDir) {
  console.error('usage: node skill-coverage.ts --state <crawl-state> [--today yyyy-mm-dd] [--terms 40] [--min 3] [--field name]');
  process.exit(2);
}
const today = flag('today', new Date().toISOString().slice(0, 10))!;
const TERMS = Number(flag('terms', '40'));
const onlyField = flag('field');
/** An unknown word is listed once this many different companies use it. */
const MIN_COMPANIES = Number(flag('min', '3'));
/** Postings read per field for the unknown-word lists: enough to rank, small enough to hold in memory. */
const SAMPLE = 1500;
const PER_BOARD = 3;

const jobs = (await liveJobs(new FileStore(stateDir), today)).filter((j) => countryOf(j.locations.map(cleanLocation).filter(Boolean)) !== 'intl');
if (!jobs.length) {
  console.log(`No live US or remote jobs in ${stateDir} for ${today}.`);
  process.exit(0);
}

interface FieldStat {
  jobs: number;
  withText: number;
  one: number;
  three: number;
  skills: number;
  bySkill: Map<string, number>;
  sample: IndexedJob[];
  perBoard: Map<string, number>;
}
const stats = new Map<Field, FieldStat>();
const column: string[] = [];
let ms = 0;
for (const j of jobs) {
  const field = fieldOf(j.title);
  let s = stats.get(field);
  if (!s) stats.set(field, (s = { jobs: 0, withText: 0, one: 0, three: 0, skills: 0, bySkill: new Map(), sample: [], perBoard: new Map() }));
  const t0 = performance.now();
  const found = postingSkills(j.title, j.description, j.company);
  ms += performance.now() - t0;
  column.push(found.join('|'));
  s.jobs++;
  if (!j.description) continue;
  // Coverage is judged on postings that came with their text; a title alone rarely names a skill.
  s.withText++;
  if (found.length >= 1) s.one++;
  if (found.length >= 3) s.three++;
  s.skills += found.length;
  for (const name of found) s.bySkill.set(name, (s.bySkill.get(name) ?? 0) + 1);
  const n = s.perBoard.get(j.board) ?? 0;
  if (n < PER_BOARD) {
    s.perBoard.set(j.board, n + 1);
    s.sample.push(j);
  }
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '-');
const all = [...stats.values()].reduce((a, s) => ({ jobs: a.jobs + s.jobs, withText: a.withText + s.withText, one: a.one + s.one, three: a.three + s.three, skills: a.skills + s.skills }), { jobs: 0, withText: 0, one: 0, three: 0, skills: 0 });
console.log(`Skills coverage, ${today}: ${all.jobs} US + remote jobs, ${all.withText} with posting text.`);
console.log(`Names 1+ skills: ${pct(all.one, all.withText)} · 3+ skills: ${pct(all.three, all.withText)} · ${(all.skills / Math.max(1, all.withText)).toFixed(1)} skills per posting.`);
const raw = column.join('\n');
// The same column as numbers into a table of names, most common first: what the index would ship instead.
const uses = new Map<string, number>();
for (const row of column) for (const name of row ? row.split('|') : []) uses.set(name, (uses.get(name) ?? 0) + 1);
const table = [...uses].sort((a, b) => b[1] - a[1]).map(([name]) => name);
const idOf = new Map(table.map((name, i) => [name, i.toString(36)]));
const ids = `${table.join('|')}\n${column.map((row) => (row ? row.split('|').map((name) => idOf.get(name)).join(' ') : '')).join('\n')}`;
const kinds = { tool: 0, practice: 0, credential: 0 };
for (const [name, n] of uses) kinds[SKILL_KIND.get(name) ?? 'tool'] += n;
console.log(`Reading skills took ${(ms / jobs.length).toFixed(2)} ms a posting (${Math.round(ms / 1000)} s in all). ${table.length} different skills; mentions: ${kinds.tool} tools, ${kinds.practice} practices, ${kinds.credential} licenses and certifications.`);
console.log(`Skills column of the index: as names ${raw.length} bytes, ${gzipSync(raw).length} gzipped; as numbers into a table ${ids.length} bytes, ${gzipSync(ids).length} gzipped.`);
const sizes = column.map((row) => (row ? row.split('|').length : 0)).sort((a, b) => a - b);
console.log(`Skills on one posting: median ${sizes[sizes.length >> 1]}, 90% have at most ${sizes[Math.floor(sizes.length * 0.9)]}, most ${sizes[sizes.length - 1]}.`);

console.log('\nfield\tjobs\twith text\t1+ skills\t3+ skills\tper posting');
for (const [field, s] of [...stats].sort((a, b) => b[1].jobs - a[1].jobs)) {
  console.log(`${field}\t${s.jobs}\t${s.withText}\t${pct(s.one, s.withText)}\t${pct(s.three, s.withText)}\t${(s.skills / Math.max(1, s.withText)).toFixed(1)}`);
}

// ---------------------------------------------------------------- words the dictionary doesn't know yet

const STOP = new Set(
  `a an and are as at be been being but by can could do does for from has have how if in into is it its may more most must not of on or our out
  over per should so such than that the their them then there these they this those through to under up upon us via was we were what when where
  which while who will with within would you your yours ability able across also any based both each etc every experience experienced including
  like new one other own plus preferred proven related relevant required requirements responsibilities role strong team teams well work working
  years year excellent good great highly knowledge understanding skills skill familiarity familiar demonstrated solid using use used help ensure
  make making build building support provide providing key level high time day days company candidate candidates position job opportunity
  environment people ideal minimum least bachelor bachelors degree equivalent field nice bonus join looking seeking want need needs all about
  about's we're you'll we'll you're it's is are no yes include includes within without between during after before while because across`
    .split(/\s+/)
    .filter(Boolean),
);
/** Capitalised words that start bullets and sentences everywhere, or name places and times: never a skill. */
const CAP_STOP = new Set(
  `Experience Experienced Ability Able Strong Excellent Knowledge Proficiency Proficient Must Minimum Required Preferred Bachelor Bachelors
  Master Masters Degree The We You Our Your This That These Those What Who Why How Work Working Team Company Job Role Position United States
  US USA U.S America American North English January February March April May June July August September October November December Monday
  Tuesday Wednesday Thursday Friday Saturday Sunday Remote Hybrid Full Part Time Senior Junior Manager Director Lead Associate Assistant
  Engineer Specialist Analyst Coordinator Representative Please Note If In At As For To And Or With On By Of An A All Any Each Other New`
    .split(/\s+/)
    .filter(Boolean),
);
const known = new Map<string, boolean>();
const isKnown = (term: string) => {
  let k = known.get(term);
  // A scan term is lower-cased: read it also as a skill's own name ("react" for React).
  if (k === undefined) known.set(term, (k = findSkills(term).size > 0 || [...currentSkillNames([term])].some((name) => SKILL_KIND.has(name))));
  return k;
};

interface Count {
  n: number;
  last: string;
  shown: string;
}
const bump = (map: Map<string, Count>, key: string, shown: string, board: string) => {
  const c = map.get(key);
  if (!c) map.set(key, { n: 1, last: board, shown });
  else if (c.last !== board) {
    c.n++;
    c.last = board;
  }
};
const top = (map: Map<string, Count>) =>
  [...map.values()]
    .filter((c) => c.n >= MIN_COMPANIES)
    .sort((a, b) => b.n - a.n || a.shown.localeCompare(b.shown))
    .slice(0, TERMS * 4)
    .filter((c) => !isKnown(c.shown))
    .slice(0, TERMS)
    .map((c) => `${c.shown} ${c.n}`)
    .join(' · ');

for (const [field, s] of [...stats].sort((a, b) => b[1].jobs - a[1].jobs)) {
  if (onlyField && field !== onlyField) continue;
  const step = Math.max(1, Math.ceil(s.sample.length / SAMPLE));
  const sample = s.sample.filter((_, i) => i % step === 0);
  const caps = new Map<string, Count>();
  const grams = new Map<string, Count>();
  for (const j of sample) {
    const company = new Set(j.company.toLowerCase().split(/\W+/));
    for (const { text } of askLines(j.description, j.company)) {
      // Names and acronyms: runs of capitalised words, not counting the word that only starts a sentence or bullet.
      const words = [...text.matchAll(/[A-Za-z0-9][A-Za-z0-9+#&.'’/-]*/g)].map((m) => ({ w: m[0].replace(/[.'’/-]+$/, ''), at: m.index, end: m.index + m[0].length }));
      for (let i = 0; i < words.length; i++) {
        const first = words[i]!;
        const starts = i === 0 || /[.!?:•·]\s*$/.test(text.slice(0, first.at));
        const strong = (w: string) => /^[A-Z0-9][A-Z0-9+#&./-]+$/.test(w) || /^[A-Z][a-z0-9]+[A-Z]/.test(w);
        if (!/^[A-Z]/.test(first.w) || CAP_STOP.has(first.w) || (starts && !strong(first.w))) continue;
        let run = first.w;
        let k = i;
        while (k + 1 < words.length && k - i < 2 && /^[A-Z0-9]/.test(words[k + 1]!.w) && !CAP_STOP.has(words[k + 1]!.w) && text.slice(words[k]!.end, words[k + 1]!.at) === ' ') {
          k++;
          run += ` ${words[k]!.w}`;
        }
        i = k;
        if (run.length < 2 || run.length > 40 || /^\d+$/.test(run) || run.toLowerCase().split(/\W+/).every((w) => company.has(w))) continue;
        bump(caps, run.toLowerCase(), run, j.board);
      }
      // Plain phrases: two and three words in a row, between punctuation.
      for (const segment of text.toLowerCase().split(/[,;:()[\]|•·–—!?]|\.(?:\s|$)|\s-\s/)) {
        const w = segment.match(/[a-z][a-z0-9+#&'’-]*/g) ?? [];
        for (const n of [2, 3]) {
          for (let i = 0; i + n <= w.length; i++) {
            const gram = w.slice(i, i + n);
            if (STOP.has(gram[0]!) || STOP.has(gram[n - 1]!) || (n === 2 && gram.some((x) => x.length < 3))) continue;
            const key = gram.join(' ');
            bump(grams, key, key, j.board);
          }
        }
      }
    }
  }
  console.log(`\n## ${field} (${FIELD_LABELS[field]}): ${s.jobs} jobs, ${s.withText} with text, ${pct(s.one, s.withText)} name 1+ skills, ${pct(s.three, s.withText)} name 3+; unknown words from ${sample.length} postings at ${new Set(sample.map((j) => j.board)).size} companies`);
  console.log(`found most: ${[...s.bySkill].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => `${k} ${pct(n, s.withText)}`).join(' · ') || 'nothing'}`);
  console.log(`unknown names (companies): ${top(caps) || 'none'}`);
  console.log(`unknown phrases (companies): ${top(grams) || 'none'}`);
}

// ---------------------------------------------------------------- is what it finds right?

interface Seen {
  n: number;
  boards: Set<string>;
  quotes: string[];
}
const seenSkill = new Map<string, Seen>();
const scanTerms = new Map<string, Count>();
const audit = [...stats.values()].flatMap((s) => s.sample.filter((_, i) => i % Math.max(1, Math.ceil(s.sample.length / 400)) === 0));
for (const j of audit) {
  const whole = `${j.title}\n${j.description}`;
  for (const { text } of askLines(j.description, j.company)) {
    for (const m of skillMentions(text, [], whole)) {
      let e = seenSkill.get(m.name);
      if (!e) seenSkill.set(m.name, (e = { n: 0, boards: new Set(), quotes: [] }));
      e.n++;
      if (e.quotes.length < 2 && !e.boards.has(j.board)) {
        const at = text.indexOf(m.text);
        e.quotes.push(`${at > 45 ? '…' : ''}${text.slice(Math.max(0, at - 45), at)}[${m.text}]${text.slice(at + m.text.length, at + m.text.length + 45)}`.replace(/\s+/g, ' '));
      }
      e.boards.add(j.board);
    }
  }
  for (const t of extractTerms(j.title, j.description)) if (t.kind === 'hard' && !isKnown(t.term)) bump(scanTerms, t.term, t.term, j.board);
}
console.log(`\n## In the posting's own words: the ${seenSkill.size} skills found in ${audit.length} sampled postings (skill, companies: two quotes)`);
for (const [name, e] of [...seenSkill].sort((a, b) => b[1].boards.size - a[1].boards.size)) {
  console.log(`${name} (${SKILL_KIND.get(name)?.[0] ?? '?'}), ${e.boards.size}: ${e.quotes.join('  ||  ')}`);
}
console.log(`\n## Keyword-scan terms that are not dictionary skills, most common first (companies)`);
console.log(top(scanTerms) || 'none');
console.log(
  [...scanTerms.values()]
    .filter((c) => /\d/.test(c.shown) || /^(?:[a-z]{2}|remote|hybrid)$/.test(c.shown))
    .sort((a, b) => b.n - a.n)
    .slice(0, 60)
    .map((c) => `${c.shown} ${c.n}`)
    .join(' · ') || 'no terms with digits or two letters',
);

