import type { MasterResume } from '../config/schema.ts';
import { SKILL_KIND, findSkills, resumeSkillDefs, skillMentions } from '../ranking/skills.ts';

/**
 * A quick checkup of the person's own resume: what is missing or weak, most important first, in plain words.
 * Every rule is a fixed check that runs on their device. A tip only points at a line or a blank; it never writes,
 * rewords or adds anything, and it never asks for a fact the person may not have ("where you can").
 */
export type TipRule = 'name' | 'email' | 'phone' | 'capitals' | 'dates' | 'summary' | 'skills' | 'thin' | 'short' | 'opener' | 'pronoun' | 'numbers' | 'long' | 'location' | 'repeat' | 'spelling' | 'unlisted';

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
  /** Skills their own job lines name and their Skills list leaves out, in the words of those lines. */
  add?: string[];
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
/**
 * What helps most comes first, since only a few show at once: being reachable, then what a recruiter or an employer's
 * software trips over, then how the work reads, then finish.
 */
const ORDER: readonly TipRule[] = ['name', 'email', 'phone', 'dates', 'spelling', 'capitals', 'skills', 'unlisted', 'thin', 'short', 'opener', 'numbers', 'summary', 'pronoun', 'long', 'location', 'repeat'];
/** Slips seen often on resumes, each with only one word it can mean and none a word in Spanish or French. Never a guess: a word not listed here is left alone. */
const SLIPS: ReadonlyMap<string, string> = new Map(
  `acheived achieved, acheive achieve, accomodate accommodate, accomodated accommodated, accross across, adminstrative administrative, adminstration administration, assitant assistant, assited assisted, availible available, begining beginning, buisness business, calender calendar, catagory category, colaborated collaborated, collegue colleague, collegues colleagues, comunication communication, communciation communication, commitee committee, completly completely, custmer customer, custmers customers, costumer customer, costumers customers, custumer customer, custumers customers, definately definitely, develope develop, developement development, enviroment environment, equiptment equipment, equipement equipment, excelent excellent, experiance experience, expereince experience, experince experience, familar familiar, goverment government, guarenteed guaranteed, handeled handled, implimented implemented, independant independent, independantly independently, inventroy inventory, knowlege knowledge, knowledgable knowledgeable, liason liaison, maintainance maintenance, maintenence maintenance, maintence maintenance, maintianed maintained, managment management, manger manager, neccessary necessary, necesary necessary, occured occurred, oppurtunity opportunity, orginization organization, organizied organized, performace performance, prefered preferred, proccess process, proccessed processed, proffesional professional, professionaly professionally, recieve receive, recieved received, recieving receiving, reciept receipt, reciepts receipts, recomended recommended, refered referred, responsibilty responsibility, responsibilites responsibilities, resturant restaurant, restaraunt restaurant, retial retail, schedual schedule, scheduel schedule, seperate separate, seperated separated, succesful successful, successfull successful, sucessful successful, succesfully successfully, sucessfully successfully, superviser supervisor, supervisior supervisor, supervized supervised, technicain technician, thier their, transfered transferred, untill until, usualy usually, wich which, writting writing`
    .split(',')
    .map((p) => p.trim().split(' ') as [string, string]),
);
/** The first listed slip in a line, as written there. A costumer sews and a manger holds hay: those two are left out where the line is about that. */
function slipIn(line: string): { word: string; right: string } | null {
  for (const [word] of line.matchAll(/[A-Za-z]+/g)) {
    const right = SLIPS.get(word.toLowerCase());
    if (right && !(/^costumer/i.test(word) && /\b(?:theat|costume|sew|wardrobe|stage|film|dress)/i.test(line)) && !(/^manger/i.test(word) && /\b(?:garde|nativity|animal|horse|cattle|feed)/i.test(line)))
      return { word, right: /^[A-Z]/.test(word) ? right[0]!.toUpperCase() + right.slice(1) : right };
  }
  return null;
}
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? ''));
const ADD_AT_MOST = 4;
/** Tools the job titles and lines name and the Skills list doesn't. Only tools: a practice or a license in a line isn't always one the person holds. */
function unlistedTools(m: MasterResume): string[] {
  const items = m.skills.flatMap((s) => s.items).filter(Boolean);
  const listed = findSkills(items.join('\n'), resumeSkillDefs(items));
  // Named under a heading of its own ("Software", "Certifications") counts as listed too.
  const all = [...items, ...m.certifications, ...(m.sections ?? []).flatMap((s) => (s.kind === 'other' ? (s.lines ?? []).map((l) => l.text) : []))].join('\n').toLowerCase();
  const out = new Map<string, string>();
  for (const e of m.experience) for (const b of e.bullets) for (const s of skillMentions(b.text)) {
    if (SKILL_KIND.get(s.name) !== 'tool' || listed.has(s.name) || out.has(s.name) || all.includes(s.text.toLowerCase())) continue;
    out.set(s.name, s.text.trim());
  }
  return [...new Set(out.values())].slice(0, ADD_AT_MOST);
}
/** "Technologies: Java, Kafka" is a list, not something done. */
const LIST = /^[A-Z][\w&/ ]{2,30}:\s/;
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
  const tools = unlistedTools(m);
  const adding = tools.length ? { add: tools } : {};
  if (!m.skills.some((s) => s.items.length)) tips.push({ rule: 'skills', text: tools.length ? `Add your skills. Your jobs mention ${and(tools)}.` : 'Add your skills. Recruiters search for them.', field: 'skills', ...adding });
  else if (tools.length) tips.push({ rule: 'unlisted', text: `Your jobs mention ${and(tools)}, but your skills list doesn’t.`, field: 'skills', ...adding });

  const written = [
    { line: summary, field: 'summary' },
    ...m.experience.flatMap((e, i) => [{ line: e.title, field: `title-${i}` }, ...e.bullets.map((b) => ({ line: b.text.trim(), field: `job:${i}` }))]),
  ].flatMap((x) => {
    const slip = slipIn(x.line);
    return slip ? [{ ...x, ...slip }] : [];
  });
  if (written[0]) tips.push({ rule: 'spelling', text: `Check the spelling: “${written[0].word}” is usually “${written[0].right}”.`, line: written[0].line, ...(written.length > 1 ? { more: written.length - 1 } : {}), field: written[0].field });

  const first = m.experience[0];
  if (first && first.bullets.length < 2) tips.push({ rule: 'thin', text: `${label(first)}: add one or two more things you did.`, field: 'job:0' });
  else {
    const bare = m.experience.findIndex((e) => !e.bullets.length);
    if (bare > 0) tips.push({ rule: 'thin', text: `${label(m.experience[bare]!)}: add one thing you did there.`, field: `job:${bare}` });
  }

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

  // Numbers: only when almost no line has one, or none in the job read first, and pointing at a line that is otherwise fine.
  const numbered = all.filter((l) => NUMBER.test(l.text)).length;
  const newest = all.filter((l) => l.i === 0);
  if (all.length >= 3 && (numbered * 4 < all.length || (newest.length >= 3 && !newest.some((l) => NUMBER.test(l.text))))) {
    const pick = all.map((l, n) => ({ ...l, n })).find((l) => !taken.has(l.n) && !NUMBER.test(l.text) && !LIST.test(l.text));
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
  return tips.sort((a, b) => ORDER.indexOf(a.rule) - ORDER.indexOf(b.rule));
}
