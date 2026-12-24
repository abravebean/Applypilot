import type { MasterResume } from '../config/schema.ts';

/**
 * A quick checkup of the person's own resume: what is missing or weak, most important first, in plain words.
 * Every rule is a fixed check that runs on their device. A tip only points at a line or a blank; it never writes,
 * rewords or adds anything, and it never asks for a fact the person may not have ("where you can").
 */
export type TipRule = 'name' | 'email' | 'phone' | 'capitals' | 'dates' | 'summary' | 'skills' | 'thin' | 'short' | 'opener' | 'pronoun' | 'numbers' | 'long' | 'location' | 'repeat';

export interface ResumeTip {
  rule: TipRule;
  /** What to do, in one short sentence. */
  text: string;
  /** The person's own line the tip is about, exactly as they wrote it. */
  line?: string;
  /** How many other lines have the same problem. */
  more?: number;
  /** Where to fix it on the resume form: a field's name, or `job:<n>` / `dates:<n>` for the nth job (from 0). */
  field: string;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_OK = /^(\d{4}(-(0[1-9]|1[0-2]))?|present)$/;
/**
 * Openers that list a duty instead of something done. Kept narrow on purpose: "Assisted with…", "Helped with…" and
 * "In charge of…" say truthfully what the person's part was, and a tip against them would push toward overstating.
 */
const WEAK_OPENER = /^(?:(?:was|were|am|is)\s+)?(?:responsible for|tasked with)\b|^(?:my\s+)?(?:duties|responsibilities|tasks)\s+(?:included?|were|are|involved?)\b/i;
/** "I trained…", "My job was…"; not "I-9 forms", "IT support" or a name such as "My Health Online". */
const PRONOUN = /^(?:[Ii]|[Ii]['’](?:m|ve|d)|[Mm]y)\s+[a-z]/;
/** Two words can be a whole fact: "Forklift certified", "Licensed electrician". */
const CREDENTIAL = /\b(?:certif|licen[sc]|registered|clearance|bilingual|fluent)/i;
const NUMBER = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|half|twice|doubled?|tripled?)\b/i;
const LONG_LINE = 240;
const LONG_SUMMARY = 450;

const label = (e: { title: string; company: string }) => [e.title, e.company].filter(Boolean).join(' at ') || 'A job';

export function resumeTips(m: MasterResume): ResumeTip[] {
  const tips: ResumeTip[] = [];
  const c = m.contact;
  if (!c.name.trim()) tips.push({ rule: 'name', text: 'Add your name.', field: 'name' });
  if (!c.email.trim()) tips.push({ rule: 'email', text: 'Add your email so employers can reply.', field: 'email' });
  else if (!EMAIL_OK.test(c.email.trim())) tips.push({ rule: 'email', text: 'Check your email address. It looks unfinished.', line: c.email.trim(), field: 'email' });
  if (!c.phone.trim()) tips.push({ rule: 'phone', text: 'Add your phone number. Many employers call.', field: 'phone' });

  // Typed on a phone, all in lowercase: the resume prints it exactly so.
  const small = (s: string) => /^[a-z]{2,}(?![A-Za-z]*[A-Z])/.test(s.trim());
  if (small(c.name)) tips.push({ rule: 'capitals', text: 'Start your name with capital letters.', line: c.name.trim(), field: 'name' });
  const plain = m.experience.flatMap((e, i) => [e.title, ...e.bullets.map((b) => b.text)].filter(small).map((line) => ({ line, i })));
  // One small letter among many lines is a slip, not a habit worth a tip of its own.
  if (plain[0] && plain.length * 2 >= m.experience.reduce((n, e) => n + 1 + e.bullets.length, 0)) tips.push({ rule: 'capitals', text: 'Start each job title and line with a capital letter.', line: plain[0].line, ...(plain.length > 1 ? { more: plain.length - 1 } : {}), field: `${plain[0].line === m.experience[plain[0].i]!.title ? 'title-' : 'job:'}${plain[0].i}` });

  const undated = m.experience.map((e, i) => ({ e, i })).filter(({ e }) => !DATE_OK.test(e.start) || !DATE_OK.test(e.end));
  if (undated.length === 1) tips.push({ rule: 'dates', text: `${label(undated[0]!.e)}: add when you worked there.`, field: `dates:${undated[0]!.i}` });
  else if (undated.length) tips.push({ rule: 'dates', text: `Add when you worked at ${undated.length} of your jobs.`, field: `dates:${undated[0]!.i}` });

  const summary = (m.summaries.find((s) => s.approved) ?? m.summaries[0])?.text.trim() ?? '';
  if (!summary) tips.push({ rule: 'summary', text: 'Add a sentence about you. It goes at the top.', field: 'summary' });
  if (!m.skills.some((s) => s.items.length)) tips.push({ rule: 'skills', text: 'Add your skills. Recruiters search for them.', field: 'skills' });

  const first = m.experience[0];
  if (first && first.bullets.length < 2) tips.push({ rule: 'thin', text: `${label(first)}: add one or two more things you did.`, field: 'job:0' });

  // Each line is reported once, under the first rule it breaks.
  const all = m.experience.flatMap((e, i) => e.bullets.map((b) => ({ text: b.text.trim(), i })));
  const taken = new Set<number>();
  const flag = (rule: TipRule, text: string, test: (line: string) => boolean) => {
    const hits = all.map((l, n) => ({ ...l, n })).filter((l) => !taken.has(l.n) && test(l.text));
    for (const h of hits) taken.add(h.n);
    if (hits[0]) tips.push({ rule, text, line: hits[0].text, ...(hits.length > 1 ? { more: hits.length - 1 } : {}), field: `job:${hits[0].i}` });
  };
  flag('short', 'Say more here: what you did, and how much or how often.', (l) => l.split(/\s+/).length <= 2 && !CREDENTIAL.test(l));
  // A line that already gives a number is concrete enough, whatever it starts with.
  flag('opener', 'Start with what you did, not with your duties.', (l) => WEAK_OPENER.test(l) && !NUMBER.test(l));
  flag('pronoun', 'Start with the action. Resumes leave out “I” and “my”.', (l) => PRONOUN.test(l));
  flag('long', 'Shorten this line, or split it in two.', (l) => l.length > LONG_LINE);

  // Numbers: only when almost no line has one, and pointing at a line that is otherwise fine.
  const numbered = all.filter((l) => NUMBER.test(l.text)).length;
  if (all.length >= 3 && numbered * 4 < all.length) {
    const pick = all.map((l, n) => ({ ...l, n })).find((l) => !taken.has(l.n) && !NUMBER.test(l.text));
    if (pick) tips.push({ rule: 'numbers', text: 'Add a number where you can: how many, how much or how often.', line: pick.text, field: `job:${pick.i}` });
  }
  if (summary.length > LONG_SUMMARY) tips.push({ rule: 'summary', text: 'Trim the sentence about you to three lines or less.', field: 'summary' });
  if (!c.location.trim()) tips.push({ rule: 'location', text: 'Add your city and state.', field: 'location' });

  // The same first word again and again reads as a list of duties.
  const starts = new Map<string, { n: number; word: string; i: number }>();
  for (const l of all) {
    const word = l.text.match(/^[A-Za-z][A-Za-z'’-]+/)?.[0];
    if (!word || PRONOUN.test(l.text)) continue;
    const k = word.toLowerCase();
    const s = starts.get(k) ?? { n: 0, word, i: l.i };
    s.n++;
    starts.set(k, s);
  }
  const top = [...starts.values()].sort((a, b) => b.n - a.n)[0];
  if (top && top.n >= 3 && top.n * 3 > all.length) tips.push({ rule: 'repeat', text: `${top.n} lines start with “${top.word}”. Change a few of them.`, field: `job:${top.i}` });
  return tips;
}
