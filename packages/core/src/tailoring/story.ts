import { scan } from '../ranking/keyword-scan.ts';
import { firstPerson } from './why-here.ts';

/**
 * Answers to "Tell us about a time when…". A resume line says what someone did, hardly ever what was going on or how
 * it ended, so the line only starts the answer: the rest is asked for, one small box each, and stays a marked blank
 * until the person fills it. Nothing here makes up an event, a result or a feeling.
 */

export interface StoryTopic {
  id: string;
  /** Ends "Tell us about a time when…". */
  when: string;
  /** Wording that shows a line may be about this. None: a resume doesn't tell these. */
  shows?: RegExp;
}

export const STORY_TOPICS: readonly StoryTopic[] = [
  { id: 'problem', when: 'you solved a hard problem', shows: /\b(troubleshoot\w*|troubleshot|diagnos\w*|resolv\w*|solv\w*|debug\w*|root causes?|investigat\w*|repair\w*|fix(ed|es|ing)?)\b/i },
  { id: 'customer', when: 'you helped a customer or patient', shows: /\b(customers?|clients?|patients?|guests?|residents?|callers?|shoppers?|famil(y|ies)|complaints?)\b/i },
  { id: 'team', when: 'you worked with a team', shows: /\b(teams?|teammates?|collaborat\w*|cross-functional|partner(ed|ing) with|work(ed|ing) with|coordinat\w* with|alongside|co-?workers)\b/i },
  { id: 'pressure', when: 'you were very busy or had a tight deadline', shows: /\b(deadlines?|fast-paced|high[- ]volume|peak|rush|busy|same[- ]day|urgent|emergenc(y|ies)|on time|under pressure|prioriti\w*|triag\w*|\d[\d,]*\+? .*(per|an?|each|every) (day|shift|hour|night))\b/i },
  { id: 'lead', when: 'you led or trained people', shows: /\b(led (?!to\b)|supervis\w*|train(ed|ing) (?!in\b|on\b)|mentor\w*|coach\w*|oversaw|onboard(ed|ing)|manag\w+ (a |the )?(team|staff|crew|people|\d+))/i },
  { id: 'mistake', when: 'you caught a mistake', shows: /\b(caught|errors?|mistakes?|defects?|bugs?|discrepanc(y|ies)|accuracy|audit(ed|s|ing)?|inspect(ed|ing)?|reconcil\w*|double-check\w*)\b/i },
  { id: 'better', when: 'you made something work better', shows: /\b(improv\w*|reduc\w*|streamlin\w*|automat(ed|ing)|increas\w*|cut (?=.*(\d|costs?|times?|waste|waits?|errors?))|redesign\w*|introduc\w*|simplif\w*|sped up|saved (?=.*(\d|time|money|costs?|hours?)))\b/i },
  { id: 'learn', when: 'you had to learn something fast', shows: /\b(learn(ed|ing|t)?|cross-trained|trained (in|on)|new (system|software|tool|process|equipment)|migrat\w*|transition\w*|adopted)\b/i },
  { id: 'conflict', when: 'you disagreed with someone at work' },
  { id: 'failure', when: 'something went wrong' },
];
export const storyTopic = (id: string): StoryTopic | undefined => STORY_TOPICS.find((t) => t.id === id);

/** One of the person's own lines, said in the first person, and the job or project it is from. */
export interface StoryLine {
  text: string;
  /** "At Hope Hospital". */
  at: string;
  /** "This was at Hope Hospital, in my job as Charge Nurse." */
  scene: string;
}

interface Role { title: string; company: string; bullets: ReadonlyArray<{ text: string }> }
interface Project { name: string; bullets: ReadonlyArray<{ text: string }> }
export interface StoryResume { experience: readonly Role[]; projects: readonly Project[] }

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const FEW_WORDS = 3;
/** "Fixed income reporting" is a trade, not a repair. */
const NO_VERB = /^fixed[- ](income|assets?|price|rate|term|cost)/i;

/** "I was responsible for ..." is how that line is said; other lines without a plain verb can't start a story. */
const said = (line: string) => NO_VERB.test(line) ? null : firstPerson(line) ?? (/^responsible for \w/i.test(line) ? `I was r${line.slice(1)}` : null);

/**
 * The person's lines that may be about this topic, the likeliest first. Empty when none is: they tell it themselves.
 * `job` puts lines that show what its posting asks for ahead.
 */
export function storyLines(resume: StoryResume, topic: StoryTopic, job?: { title: string; company: string; description?: string }): StoryLine[] {
  const { shows } = topic;
  if (!shows) return [];
  const places = [
    ...resume.experience.map((e) => {
      const [title, company] = [squash(e.title), squash(e.company)];
      return { at: company ? `At ${company}` : `As ${title}`, scene: company ? `This was at ${company}${title ? `, in my job as ${title}` : ''}.` : `This was in my job as ${title}.`, bullets: e.bullets };
    }),
    ...resume.projects.map((p) => ({ at: `In my project ${squash(p.name)}`, scene: `This was in my project ${squash(p.name)}.`, bullets: p.bullets })),
  ];
  return places
    .flatMap(({ at, scene, bullets }) =>
      bullets.flatMap((b) => {
        const line = squash(b.text).replace(/[\s.;,]+$/, '');
        const text = line.split(' ').length >= FEW_WORDS && shows.test(line) ? said(line) : null;
        if (!text) return [];
        const asked = job?.description ? scan(line, job.description, job.title, job.company).matched.length : 0;
        return [{ line: { text, at, scene }, rank: asked + (hasResult(text) ? 1 : 0) }];
      }),
    )
    .sort((a, b) => b.rank - a.rank)
    .map((x) => x.line);
}

/** The line itself says how it ended: "cut wait times by 20%". */
export const hasResult = (line: string) =>
  /\b(reduc|cut|increas|improv|sav(ed|ing)|grew|rais(ed|ing)|boost|lower|decreas|shorten)\w*\b.*(\d ?%|\d percent|\$ ?\d|\bby \d|\bfrom \d)/i.test(line);

/** What the person tells, in their own words. */
export interface StoryParts {
  before: string;
  hard: string;
  did: string;
  after: string;
  learned: string;
}
export type StoryPart = keyof StoryParts;
export const NO_PARTS: StoryParts = { before: '', hard: '', did: '', after: '', learned: '' };

/** The question each box asks, and the blank it leaves in the answer. */
export const STORY_ASKS: Record<StoryPart, { ask: string; blank: string }> = {
  before: { ask: 'What was going on?', blank: 'what was going on' },
  hard: { ask: 'What made it hard?', blank: 'what made it hard' },
  did: { ask: 'What did you do?', blank: 'what you did' },
  after: { ask: 'How did it turn out?', blank: 'how it turned out' },
  learned: { ask: 'What did you learn?', blank: 'what you learned' },
};

export const STORY_LENGTHS = ['short', 'medium', 'long'] as const;
export type StoryLength = (typeof STORY_LENGTHS)[number];
const PARTS_OF: Record<StoryLength, readonly StoryPart[]> = {
  short: ['did', 'after'],
  medium: ['before', 'did', 'after'],
  long: ['before', 'hard', 'did', 'after', 'learned'],
};

/** The boxes this length needs, in the order the story is told. */
export const storyParts = (length: StoryLength): readonly StoryPart[] => PARTS_OF[length];

export interface Story {
  /** The answer in pieces: what is written, and blanks still to fill. */
  pieces: Array<{ text: string; blank?: true }>;
  text: string;
  blanks: number;
}

const sentence = (s: string) => {
  const t = squash(s);
  return t && `${t[0]!.toUpperCase()}${t.slice(1)}${/[.!?…]["”’)]?$/.test(t) ? '' : '.'}`;
};

export function writeStory(parts: StoryParts, length: StoryLength, from?: Pick<StoryLine, 'at' | 'scene'>): Story {
  const pieces: Story['pieces'] = [];
  const did = squash(parts.did);
  // Short names the job in the same sentence: "At Hope Hospital, I trained six nurses."
  const joined = length === 'short' && from && /^I\b/.test(did);
  if (from && !joined) pieces.push({ text: from.scene });
  for (const part of storyParts(length)) {
    const own = part === 'did' && joined ? `${from.at}, ${did}` : parts[part];
    if (squash(own)) pieces.push({ text: sentence(own) });
    // A line that already says how it ended needs no second ending in the short version.
    else if (!(part === 'after' && length === 'short' && hasResult(did))) pieces.push({ text: `[${STORY_ASKS[part].blank}]`, blank: true });
  }
  return { pieces, text: pieces.map((p) => p.text).join(' '), blanks: pieces.filter((p) => p.blank).length };
}

/** A story as kept in the browser: one per topic. `line` is the resume line it started from, '' for one of their own. */
export interface SavedStory {
  topic: string;
  line: string;
  /** Where that line is from, kept so the answer still reads the same after the resume changes. */
  at: string;
  scene: string;
  parts: StoryParts;
}

export const MAX_PART = 600;

/** What was stored (or a backup held), checked: broken, unknown or repeated ones are dropped. */
export function readStories(raw: unknown): SavedStory[] {
  const out: SavedStory[] = [];
  const str = (v: unknown, max = MAX_PART) => (typeof v === 'string' ? v.slice(0, max) : '');
  for (const x of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const s = (x ?? {}) as Partial<Record<keyof SavedStory, unknown>>;
    if (typeof s.topic !== 'string' || !storyTopic(s.topic) || out.some((o) => o.topic === s.topic)) continue;
    const p = (s.parts && typeof s.parts === 'object' ? s.parts : {}) as Partial<Record<StoryPart, unknown>>;
    const parts: StoryParts = { before: str(p.before), hard: str(p.hard), did: str(p.did), after: str(p.after), learned: str(p.learned) };
    out.push({ topic: s.topic, line: str(s.line), at: str(s.at, 200), scene: str(s.scene, 400), parts });
  }
  return out;
}
