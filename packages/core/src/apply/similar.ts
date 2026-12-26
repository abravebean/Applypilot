import { countryOf } from '../config/places.ts';
import type { FormField } from './questions.ts';
import { canRemember, questionKey, type Remembered, type RememberedAnswers } from './remembered.ts';

/**
 * Finds a saved answer for a question asked in other words. Two levels, because a wrong match puts a false answer on
 * a real application:
 * - `sameQuestion`: only courtesy words, word order, plurals and spellings differ. Safe to fill.
 * - `alikeQuestions`: about the same thing, but maybe not the same question ("nights" and "evenings", "able" and
 *   "willing"). Only shown for the person to pick from, with the question it came from.
 */

/** Spellings of one thing. Never two things that are merely close. */
const SPELLING: Array<[RegExp, string]> = [
  [/\bu\.?\s?s\.?(a\.?)?(?=\W|$)|\bunited states( of america)?\b/g, ' usa '],
  [/\bcan['’]?t\b|\bcannot\b/g, ' can not '],
  [/n['’]t\b/g, ' not '],
  [/\byou['’]re\b/g, 'you are'],
  [/\byou['’]ve\b/g, 'you have'],
  [/\b(yrs?|years?|year['’]s|years['’])\b/g, 'year'],
  [/\b(lbs?|pounds?)\b/g, 'pound'],
  [/(\d)\s*\+/g, '$1 plus '],
  [/\bten[- ]key\b/g, '10 key'],
  [/\bwords per minute\b/g, 'wpm'],
  [/\bper cent\b|%/g, ' percent '],
  [/\bok\b/g, 'okay'],
  [/\be-?mail\b/g, 'email'],
  [/\bweb ?site\b/g, 'website'],
  [/&/g, ' and '],
];
const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };

/** Said around a question without changing it. */
const COURTESY =
  /\b(please|kindly)( (indicate|state|tell us|let us know|enter|provide|list|answer|select|choose))?( (one|an option|from the (list|options)))?\b|\b(required|optional|yes or no|yes no|y n|select one|choose one|if any)\b|\bwhat (is|are) your\b/g;
const FILLER = new Set('a an the of in to for at on with your you i my me do does did are is am be been have has had it that and as by currently presently personally total overall any some which what'.split(' '));

/** Words whose sides matter: with one of them, another order can be another question. */
const ORDERED = /^(than|over|before|after|from|prefer|between|instead|versus|vs|or)$/;

/** What kind of answer is asked for. Two questions of different kinds are never the same one. */
function kindOf(text: string): string {
  if (/\bhow (many|much|long|often|far|well|fast|soon)\b/.test(text)) return /\bhow (\w+)/.exec(text)![1]!;
  if (/\b(willing|open|okay|comfortable|happy|like|interested|mind)\b/.test(text)) return /\b(willing|open|okay|comfortable|happy|like|interested|mind)\b/.exec(text)![1]!;
  if (/\b(can|able|capable|could)\b/.test(text)) return 'can';
  if (/\b(must|need|require|will|would|should)\b/.test(text)) return /\b(must|need|require|will|would|should)\b/.exec(text)![1]!;
  if (/\b(have|had) you\b|\bdid you\b|\bever\b|\bpreviously\b/.test(text)) return 'past';
  if (/\b(describe|tell|summari[sz]e|share)\b/.test(text)) return 'describe';
  if (/\b(who|whose|where|which)\b/.test(text)) return /\b(who|whose|where|which)\b/.exec(text)![1]!;
  if (/\b(do|does) you (currently )?(have|own|hold|possess)\b/.test(text)) return 'have';
  if (/^\s*(do|does) you\b/.test(text)) return 'do';
  if (/^\s*are you\b/.test(text)) return 'are';
  return 'name';
}

const singular = (w: string) => (w.length > 3 && /[^aiosu]s$/.test(w) ? (/(ch|sh|x|z|s)es$/.test(w) ? w.slice(0, -2) : /ies$/.test(w) ? `${w.slice(0, -3)}y` : w.slice(0, -1)) : w);

function plain(label: string): string {
  let t = label.toLowerCase();
  for (const [from, to] of SPELLING) t = t.replace(from, to);
  t = t.replace(/[^\p{L}\p{N}+#$]+/gu, ' ').replace(COURTESY, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

interface Parts {
  kind: string;
  /** Words that carry the meaning, in order. */
  words: string[];
}
const memo = new Map<string, Parts>();
function partsOf(label: string): Parts {
  const known = memo.get(label);
  if (known) return known;
  const text = plain(label);
  const words = text
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .map((w) => NUMBERS[w] ?? singular(w));
  const out = { kind: kindOf(text), words };
  if (memo.size > 2000) memo.clear();
  memo.set(label, out);
  return out;
}

/** The same question, whatever its courtesy words, plurals and word order. */
export function sameQuestion(a: string, b: string): boolean {
  if (questionKey(a) === questionKey(b)) return true;
  const [x, y] = [partsOf(a), partsOf(b)];
  if (x.kind !== y.kind || x.words.length < 2 || x.words.length !== y.words.length) return false;
  // "Name of a manager" and "Manager name" are the same; "from A to B" and "from B to A" are not.
  if ([...x.words, ...y.words].some((w) => ORDERED.test(w))) return x.words.join(' ') === y.words.join(' ');
  return [...x.words].sort().join(' ') === [...y.words].sort().join(' ');
}

/** Words for close things. Close is enough to suggest, never to fill. */
const CLOSE: string[][] = [
  ['night', 'evening', 'overnight', 'graveyard', 'late', 'nighttime'],
  ['weekend', 'saturday', 'sunday'],
  ['car', 'vehicle', 'automobile', 'truck'],
  ['lift', 'carry', 'lifting', 'carrying', 'move'],
  ['travel', 'travelling', 'traveling', 'trip'],
  ['commute', 'commuting', 'distance', 'far'],
  ['degree', 'diploma', 'education', 'bachelor', 'college', 'university', 'school'],
  ['license', 'licence', 'licensed', 'licensure', 'certification', 'certificate', 'certified', 'credential'],
  ['language', 'fluent', 'speak', 'bilingual', 'fluency'],
  ['overtime', 'extra'],
  ['supervise', 'manage', 'managed', 'managing', 'supervised', 'lead', 'led', 'leadership', 'supervisory', 'management'],
  ['customer', 'client'],
  ['holiday', 'holidays'],
  ['type', 'typing', 'wpm'],
];
const CLOSE_TO = new Map(CLOSE.flatMap((g) => g.map((w) => [w, g[0]!] as const)));
/** In most questions, so sharing one says little. */
const WEAK = new Set(
  'work working worked job experience experienced year able willing open okay comfortable happy like interested would will can could need require required must how many much long use used using skill proficient proficiency familiar knowledge describe tell explain hold possess own ever previously following level list name type kind include including least minimum when where who may area field not no other than more there also such each current past or if so time shift position role environment profile url link hyperlink provide add include share state complete completed full'.split(' '),
);
const weight = (w: string) => (WEAK.has(w) ? 0.25 : 1);

/** An amount, a yes or no, or anything else: an answer to one makes no sense for another. */
function shapeOf(label: string): string {
  const t = plain(label);
  if (/\bhow (many|much|long|often|far|well|fast|soon)\b/.test(t)) return 'amount';
  if (/\b(what|which|where|who|whose|how|describe|tell)\b/.test(t)) return 'open';
  return /\b(do|does|did|are|is|have|has|had|can|could|will|would|must) (you|there)\b|^(willing|able)\b/.test(t) ? 'yes-no' : 'open';
}
/** "Without sponsorship?" and "need sponsorship?" are opposites, as are "able to work nights?" and "anything preventing you from working nights?": the same answer would be a lie. */
const negated = (label: string) => /\b(not|no|without|never|unable|unwilling|ineligible|uncomfortable|unauthori[sz]ed|lack|refuse|decline|oppose|opposed|object|opt out|free of|prevent(s|ing)?|concerns?|objections?|reservations?|restrictions?|limitations?|hesitant|reluctant|mind|rather|avoid|temporary|pending)\b/.test(plain(label));

/** How alike two questions are, 0 to 1. The words that carry the meaning count most. */
export function likeness(a: string, b: string): number {
  if (shapeOf(a) !== shapeOf(b) || negated(a) !== negated(b) || countryOf([a]) !== countryOf([b])) return 0;
  const set = (l: string) => new Set(partsOf(l).words.map((w) => CLOSE_TO.get(w) ?? w));
  const [x, y] = [set(a), set(b)];
  const sum = (words: Iterable<string>) => [...words].reduce((n, w) => n + weight(w), 0);
  const both = [...x].filter((w) => y.has(w));
  if (!both.some((w) => weight(w) === 1)) return 0;
  // Each names something the other doesn't (Spanish and German, two employers): another question.
  const only = (p: Set<string>, q: Set<string>) => [...p].some((w) => !q.has(w) && weight(w) === 1);
  if (only(x, y) && only(y, x)) return 0;
  return (2 * sum(both)) / (sum(x) + sum(y));
}
const ALIKE = 0.62;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The one option that says the saved answer with more words: "Yes" for "Yes, I own a car". */
function optionLike(options: string[], value: string): string | undefined {
  const v = value.trim().toLowerCase();
  const near = options.filter((o) => new RegExp(`^${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(o.trim()));
  return near.length === 1 ? near[0] : undefined;
}

export interface Choice {
  value: string;
  /** Where it comes from, for the person: a question they answered, or a line about their resume. */
  why: string;
}

const pickable = (f: FormField) => f.type === 'select' || f.type === 'radio';
/** The saved answer as this field takes it, or null. `exact`: the field offers just that. */
function fits(field: FormField, value: string): { value: string; exact: boolean } | null {
  if (pickable(field)) {
    const hit = field.options?.find((o) => same(o, value));
    if (hit) return { value: hit, exact: true };
    const near = optionLike(field.options ?? [], value);
    return near ? { value: near, exact: false } : null;
  }
  if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) return null;
  if (field.type === 'url' && !/^https?:\/\/|^[\w-]+(\.[\w-]+)+/i.test(value)) return null;
  return { value, exact: true };
}

const all = (saved: RememberedAnswers | undefined): Remembered[] => Object.values(saved ?? {});

/** The saved answer to this question asked in slightly other words. Null when two saved answers disagree. */
export function rewordedAnswer(field: FormField, saved: RememberedAnswers | undefined): { value: string; from: string } | null {
  if (!canRemember(field)) return null;
  const hits = all(saved).filter((r) => canRemember({ ...field, label: r.label }) && sameQuestion(field.label, r.label));
  const first = hits[0];
  if (!first || hits.some((h) => !same(h.value, first.value))) return null;
  const fit = fits(field, first.value);
  return fit?.exact ? { value: fit.value, from: first.label } : null;
}

const YES_NO_SKILL = /\b(experience|experienced|familiar|proficien\w*|knowledge|used|worked|working|skilled)\b/i;
/** Up to three answers to pick from, best first: from questions like this one, then from the resume's own skills. */
export function suggestAnswers(field: FormField, saved: RememberedAnswers | undefined, skills: string[] = []): Choice[] {
  if (!canRemember(field)) return [];
  const out: Choice[] = [];
  const add = (c: Choice) => {
    if (out.length < 3 && !out.some((o) => same(o.value, c.value))) out.push(c);
  };
  all(saved)
    .filter((r) => canRemember({ ...field, label: r.label }))
    .map((r) => ({ r, score: sameQuestion(field.label, r.label) ? 1 : likeness(field.label, r.label) }))
    .filter((x) => x.score >= ALIKE)
    .sort((a, b) => b.score - a.score || b.r.at.localeCompare(a.r.at))
    .forEach(({ r }) => {
      const fit = fits(field, r.value);
      if (fit) add({ value: fit.value, why: `Your answer to “${r.label}”` });
    });
  // "Do you have experience with Excel?" with Excel on the resume. Never for an amount of it, or for two things at once.
  if (pickable(field) && YES_NO_SKILL.test(field.label) && !/\d|\b(years?|and|or|not)\b|,|\//i.test(field.label)) {
    const yes = optionLike(field.options ?? [], 'Yes');
    const label = ` ${questionKey(field.label)} `;
    const skill = skills.find((s) => questionKey(s).length > 1 && label.includes(` ${questionKey(s)} `));
    if (yes && skill) add({ value: yes, why: `“${skill}” is on your resume` });
  }
  return out;
}
