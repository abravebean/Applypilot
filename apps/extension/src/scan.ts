import { findSkills } from '@applypilot/core/ranking/skills.ts';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The popup's resume scan: which words a job posting keeps using, and which of them appear in the person's resume.
 * Pure text matching on the person's own computer. A keyword counts as matched only if the resume itself contains
 * it (no implied skills), so "missing" is an honest list of words to consider, never a claim about the person.
 */
export interface ScanResult {
  score: number; // 0-100
  matched: string[];
  missing: string[];
}

const STOP = new Set(
  `about above across after again against also among and another any are around because been before being below
between both but can cannot could did does doing done down during each either else ever every few for from further
had has have having her here hers him his how however into its itself just least less like made make many may might
more most much must near need needs not now off once one only onto other others our ours out over own per please
rather same she should since some such than that the their theirs them then there these they this those though
through thus too under until upon very via was way well were what when where whether which while who whom whose why
will with within without would yet you your yours able across ability abilities apply applicant applicants candidate
candidates company companies job jobs role roles position positions team teams work working works year years month
months day days time week opportunity opportunities including include includes new strong excellent good great
preferred required requirements requirement qualifications qualification responsibilities responsibility duties
benefits salary pay compensation equal employer employment status gender race religion color national origin sexual
orientation disability veteran protected law applicable location locations remote hybrid onsite office full part
plus bonus etc using use used help join looking seeking want ideal successful key related relevant similar based
across level senior junior lead within information skills skill knowledge understanding experience experienced
environment environments ensure provide providing support supporting across closely along daily various multiple
other world people global best high highly fast range wide take part learn grow growth day-to-day app apps clear
build builds care quality test tests data write writes own owns keep run runs`.split(/\s+/),
);

/** Common tools a posting may name only once; the core dictionary is QA-focused. */
const EXTRA = `react angular vue node.js next.js python go golang rust c++ c# .net ruby rails php swift kotlin scala
graphql rest kafka spark airflow dbt snowflake terraform ansible linux azure gcp redis mongodb elasticsearch figma
tableau excel salesforce jira git github gitlab docker kubernetes aws`.split(/\s+/);
const extraDefs = EXTRA.map((name) => ({ name, pattern: new RegExp(`(^|[^a-z0-9])${esc(name)}($|[^a-z0-9+#])`, 'i'), kind: 'tool' as const }));

const words = (text: string) => text.toLowerCase().match(/[a-z][a-z0-9+#.-]*[a-z0-9+#]/g) ?? [];
const inText = (kw: string, text: string) => new RegExp(`(^|[^a-z0-9])${esc(kw)}s?($|[^a-z0-9])`, 'i').test(text);

/** Up to `max` keywords: known skills the posting names first, then its most repeated other words. */
export function jobKeywords(job: string, max = 25): string[] {
  const skills = [...findSkills(job, extraDefs)];
  const counts = new Map<string, number>();
  for (const w of words(job)) {
    const base = w.replace(/\.$/, '');
    if (base.length < 4 || STOP.has(base) || /^\d/.test(base)) continue;
    const key = base.endsWith('s') && !base.endsWith('ss') && counts.has(base.slice(0, -1)) ? base.slice(0, -1) : base;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const frequent = [...counts]
    .filter(([w, n]) => n >= 2 && !skills.some((s) => s.includes(w)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([w]) => w);
  return [...new Set([...skills, ...frequent])].slice(0, max);
}

export function scan(resume: string, job: string): ScanResult {
  const keys = jobKeywords(job);
  const resumeSkills = findSkills(resume, extraDefs);
  const matched: string[] = [];
  const missing: string[] = [];
  for (const k of keys) (resumeSkills.has(k) || inText(k, resume) ? matched : missing).push(k);
  return { score: keys.length ? Math.round((matched.length / keys.length) * 100) : 0, matched, missing };
}

/** Run in the job page when the person presses Analyze: their selection, else the posting's own text block. */
export function readPostingText(): string {
  const sel = String(globalThis.getSelection?.() ?? '').trim();
  if (sel.length > 200) return sel.slice(0, 60_000);
  const selectors = [
    '.jobs-description__content', '.jobs-box__html-content', '#jobDescriptionText', '[class*="jobDescription"]',
    '[data-automation-id="jobPostingDescription"]', '.job__description', '#content .posting-page', '[class*="description"]',
    'main', 'article',
  ];
  for (const s of selectors) {
    const el = document.querySelector<HTMLElement>(s);
    if (el && el.innerText.trim().length > 300) return el.innerText.slice(0, 60_000);
  }
  return document.body.innerText.slice(0, 60_000);
}
