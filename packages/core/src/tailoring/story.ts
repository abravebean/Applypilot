
/**
 * Answers to "Tell us about a time when…". A resume line says what someone did, hardly ever what was going on or how
 * it ended, so the line only starts the answer: the rest is asked for, one small box each, and stays a marked blank
 * until the person fills it. Nothing here makes up an event, a result or a feeling.
 */

export interface StoryTopic {
  id: string;
  /** Ends "Tell us about a time when…". */
  when: string;
  /** A form's question is about this. */
  asks: RegExp;
  /** Wording that shows a line may be about this. None: a resume doesn't tell these. */
  shows?: RegExp;
}

export const STORY_TOPICS: readonly StoryTopic[] = [
  { id: 'problem', when: 'you solved a hard problem', asks: /\b(problems?|challeng\w*|obstacles?|troubleshoot\w*|difficult (task|situation|issue))\b/i, shows: /\b(troubleshoot\w*|troubleshot|diagnos\w*|resolv\w*|solv\w*|debug\w*|root causes?|investigat\w*|repair\w*|fix(ed|es|ing)?)\b/i },
  { id: 'customer', when: 'you helped a customer or patient', asks: /\b(customers?|clients?|patients?|guests?)\b/i, shows: /\b(customers?|clients?|patients?|guests?|residents?|callers?|shoppers?|famil(y|ies)|complaints?)\b/i },
  { id: 'team', when: 'you worked with a team', asks: /\b(teams?|teamwork|collaborat\w*|work(ed|ing)? with others)\b/i, shows: /\b(teams?|teammates?|collaborat\w*|cross-functional|partner(ed|ing) with|work(ed|ing) with|coordinat\w* with|alongside|co-?workers)\b/i },
  { id: 'pressure', when: 'you were very busy or had a tight deadline', asks: /\b(deadlines?|pressure|stress\w*|busy|priorit\w*|fast-paced|workload|too much to do)\b/i, shows: /\b(deadlines?|fast-paced|high[- ]volume|peak|rush|busy|same[- ]day|urgent|emergenc(y|ies)|on time|under pressure|prioriti\w*|triag\w*|\d[\d,]*\+? .*(per|an?|each|every) (day|shift|hour|night))\b/i },
  { id: 'lead', when: 'you led or trained people', asks: /\b(led|lead|leading|leadership|trained|training others|mentor\w*|supervis\w*|coach\w*)\b/i, shows: /\b(led (?!to\b)|supervis\w*|train(ed|ing) (?!in\b|on\b)|mentor\w*|coach\w*|oversaw|onboard(ed|ing)|manag\w+ (a |the )?(team|staff|crew|people|\d+))/i },
  { id: 'mistake', when: 'you caught a mistake', asks: /\b(caught|found|noticed|spotted|prevented)\b.{0,40}\b(mistakes?|errors?|problem)\b|\battention to detail\b/i, shows: /\b(caught|errors?|mistakes?|defects?|bugs?|discrepanc(y|ies)|accuracy|audit(ed|s|ing)?|inspect(ed|ing)?|reconcil\w*|double-check\w*)\b/i },
  { id: 'better', when: 'you made something work better', asks: /\b(improv\w*|more efficient|better way|streamlin\w*|took (the )?initiative)\b/i, shows: /\b(improv\w*|reduc\w*|streamlin\w*|automat(ed|ing)|increas\w*|cut (?=.*(\d|costs?|times?|waste|waits?|errors?))|redesign\w*|introduc\w*|simplif\w*|sped up|saved (?=.*(\d|time|money|costs?|hours?)))\b/i },
  { id: 'learn', when: 'you had to learn something fast', asks: /\b(learn\w*|new skill|unfamiliar|pick(ed)? up)\b/i, shows: /\b(learn(ed|ing|t)?|cross-trained|trained (in|on)|new (system|software|tool|process|equipment)|migrat\w*|transition\w*|adopted)\b/i },
  { id: 'conflict', when: 'you disagreed with someone at work', asks: /\b(conflicts?|disagree\w*|difficult (co-?worker|colleague|person|manager|boss|team ?mate)|didn['’]t (get along|agree))\b/i },
  { id: 'failure', when: 'something went wrong', asks: /\b(fail\w*|went wrong|setbacks?|didn['’]t go (well|as planned)|(you|your)( own)? (made|make) a mistake|your (own )?mistake)\b/i },
];
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
export const storyTopic = (id: string): StoryTopic | undefined => STORY_TOPICS.find((t) => t.id === id);

/** One of the person's own lines, said in the first person, and the job or project it is from. */
export interface StoryLine {
  text: string;
  /** "At Hope Hospital". */
  at: string;
  /** "This was at Hope Hospital, in my job as Charge Nurse." */
  scene: string;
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

/** A question that asks for a story, not a fact: "Tell us about a time…", "Describe a situation where…". */
const ASKS_STORY = /\b(tell (us|me) about|describe|give (us |me )?an example|share an example|an example of)\b.{0,60}\b(time|situation|example|experience|when|where)\b|\b(a time|a situation) (when|where|that|in which|you)\b/i;
/** These are their own questions: a story about a team is no answer to one about a disagreement. */
const ALONE = ['conflict', 'failure'];

export interface StoryChoice {
  value: string;
  why: string;
}

/**
 * The person's finished stories that answer this form question, for them to tap: never filled by itself, and never a
 * story with a blank left in it. One story comes in each finished length; several come at medium length.
 */
export function storyChoices(label: string, stories: readonly SavedStory[]): StoryChoice[] {
  if (!ASKS_STORY.test(label)) return [];
  const about = STORY_TOPICS.filter((t) => t.asks.test(label));
  const alone = about.filter((t) => ALONE.includes(t.id));
  const told = (alone.length ? alone : about).flatMap((t) => stories.filter((s) => s.topic === t.id).map((s) => ({ t, s })));
  const tell = ({ t, s }: (typeof told)[number], length: StoryLength): StoryChoice[] => {
    const made = writeStory(s.parts, length, s.scene ? s : undefined);
    return made.blanks || !made.text ? [] : [{ value: made.text, why: `Your story: ${t.when} (${length})` }];
  };
  const out = told.length === 1 ? STORY_LENGTHS.flatMap((l) => tell(told[0]!, l)) : told.flatMap((x) => tell(x, 'medium'));
  return out.filter((c, i) => out.findIndex((o) => o.value === c.value) === i).slice(0, 3);
}
