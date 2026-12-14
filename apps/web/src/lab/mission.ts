/**
 * Mission control: one job, one resume, twelve agents, every step computed here with the same core rules the
 * site, extension and runner use. Nothing calls a language model and nothing leaves the browser. Each agent
 * records what it looked at and why it decided, so the page can replay the trace; the times are real.
 *
 * The swarm never writes a word: every candidate resume is a choice of the person's own lines, and every
 * candidate is checked by the validator before it can win. Screeners are simulated, deterministic scoring
 * functions, labelled as such on the page: they are not real recruiters and promise no outcome.
 */
import type { BotConfig } from '@applypilot/core/config/types.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { answerField, type Answer, type FormField } from '@applypilot/core/apply/questions.ts';
import { scoreJob } from '@applypilot/core/odds/score.ts';
import { fromConfig, toScoring } from '@applypilot/core/odds/profile-file.ts';
import type { OddsScore } from '@applypilot/core/odds/types.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { askedSkills } from '@applypilot/core/ranking/score.ts';
import { scan as keywordScan } from '@applypilot/core/ranking/keyword-scan.ts';
import { atsScan, type Ats } from '../shared.ts';
import { findSkills, resumeSkillDefs, withImplied } from '@applypilot/core/ranking/skills.ts';
import { MIN_PRECISION, trainMatcher, type Matcher } from './calibrate.ts';
import type { Similarity } from './embed/minilm.ts';
import { EVAL_TEXTS } from './eval-set.ts';
import { bootstrapLift, buildMatrix, hungarian, rng, solveMatrix, evidenceScore, type Matrix, type Requirement, type Unit } from './matrix.ts';
import { optimize, screen, screenParts, weighted, words, type Lexicon, type Optimum, type Screen } from './optimize.ts';
import { resumeRulesFor } from '@applypilot/core/onboard/setup.ts';
import { writeCoverLetter } from '@applypilot/core/tailoring/cover-letter.ts';
import { coreRoleFor, selectResume } from '@applypilot/core/tailoring/select.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';
import type { TailoredResume } from '@applypilot/core/tailoring/types.ts';
import { validateResume, type Violation } from '@applypilot/core/tailoring/validator.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { fieldOf, levelOf, statesIn } from '@applypilot/crawler/src/classify.ts';
import { fitReport, postingChecks, type PostingCheck } from '../fit.ts';
import { fullMatch, type MatchProfile } from '../match.ts';
import type { Job } from '../shared.ts';

export interface LabJob {
  id: string;
  title: string;
  company: string;
  description: string;
  location: string;
  workplace: Job['workplace'];
  /** yyyy-mm-dd or ''. */
  posted: string;
  url: string;
}

export interface LabPerson {
  master: MasterResume;
  titles: string[];
  years: number;
  /** Full config (answers included) for fictional personas; null for the visitor's own resume, whose answers we never guess. */
  config: BotConfig | null;
  fictional: boolean;
  states: string[];
  /** Resume lines the person confirmed (Proof, or a keyword line they added): the rewrite always carries them. */
  keep?: string[];
  /** Skills the person added: the rewrite's skills list always carries them. */
  keepSkills?: string[];
}

/**
 * The rewrite with every line the person confirmed: each goes back under its own role or project, word for word
 * from the resume (the validator still checks). A role or project left off the page comes back with just that line.
 */
export function withKept(r: TailoredResume, master: MasterResume, keep: readonly string[] = [], keepSkills: readonly string[] = []): TailoredResume {
  const out: TailoredResume = structuredClone(r);
  for (const text of keep) {
    const role = master.experience.find((e) => e.bullets.some((b) => b.text === text));
    if (role) {
      const b = role.bullets.find((x) => x.text === text)!;
      let at = out.experience.find((e) => e.id === role.id);
      if (!at) {
        at = { id: role.id, title: role.title, company: role.company, location: role.location ?? null, start: role.start, end: role.end, bullets: [] };
        const order = master.experience.map((e) => e.id);
        out.experience.push(at);
        out.experience.sort((a, c) => order.indexOf(a.id) - order.indexOf(c.id));
      }
      if (!at.bullets.some((x) => x.text === text)) at.bullets.push({ ...b });
      continue;
    }
    const proj = master.projects.find((p) => p.bullets.some((b) => b.text === text));
    if (proj) {
      const b = proj.bullets.find((x) => x.text === text)!;
      let at = out.projects.find((p) => p.id === proj.id);
      if (!at) out.projects.push((at = { id: proj.id, name: proj.name, ...(proj.url ? { url: proj.url } : {}), bullets: [] }));
      if (!at.bullets.some((x) => x.text === text)) at.bullets.push({ ...b });
    }
  }
  const has = (k: string) => out.skills.some((g) => g.items.some((x) => x.toLowerCase() === k.toLowerCase()));
  for (const k of keepSkills) {
    if (has(k)) continue;
    if (out.skills[0]) out.skills[0].items.push(k);
    else out.skills.push({ category: 'Skills', items: [k] });
  }
  return out;
}

export type LineKind = 'think' | 'tool' | 'ok' | 'warn' | 'gap' | 'stop';
export interface TraceLine { kind: LineKind; text: string }
export type AgentId = 'intake' | 'skills' | 'walls' | 'odds' | 'evidence' | 'swarm' | 'optimizer' | 'critic' | 'proof' | 'writer' | 'pilot' | 'director';
export interface AgentRun { id: AgentId; name: string; role: string; ms: number; status: 'ok' | 'warn' | 'stop'; lines: TraceLine[]; headline: string }

export type { Screen } from './optimize.ts';
export interface Candidate { id: string; name: string; idea: string; resume: TailoredResume; screen: Screen; valid: boolean; wins: number; heldOut: number }
export interface Swarm { candidates: Candidate[]; champion: string; baseline: Candidate; votes: number }
export interface CriticRound { round: number; ask: string; line: string; accepted: boolean; heldBefore: number; heldAfter: number; screenCost: number | null }
export interface Critic { rounds: CriticRound[]; final: { resume: TailoredResume; screen: Screen }; heldBaseline: number; heldFinal: number; ci: { mean: number; lo: number; hi: number }; ciOptimizer: { mean: number; lo: number; hi: number }; gaps: string[];
  /** Requirements with a line above the "met" cut-off on the default page, on the final page, and anywhere on the resume. */
  proven: { before: number; after: number; possible: number; total: number };
  /** Share of 1,000 random screener weightings (flat Dirichlet) under which the optimizer's page still beats or ties every swarm strategy. */
  robust: number;
  /** The page's load-bearing lines: removing one loses the proof of a requirement (exact leave-one-out on the evidence matrix). */
  loadBearing: Array<{ line: string; req: string; drop: number }>;
  /** False when the matcher is at chance: then no proof is asked for and no lift is claimed. */
  usable: boolean }
export interface Verdict { call: 'apply' | 'review' | 'skip'; text: string; why: string[]; left: number }

export interface FormRow { label: string; required: boolean; outcome: 'filled' | 'asks-you' | 'skipped'; value: string; why: string }

export { atsScan, type Ats } from '../shared.ts';

export interface Mission {
  job: LabJob;
  person: { name: string; fictional: boolean };
  agents: AgentRun[];
  totalMs: number;
  fit: { score: number; skillScore: number; matched: string[]; missing: string[]; reasons: string[]; gaps: string[] };
  asked: Array<{ skill: string; weight: number; have: boolean; context: 'required' | 'preferred' | 'other' }>;
  /** The extension's job-analytics keyword scan: the posting's words the resume has and lacks. */
  keywords: { matched: string[]; missing: string[] };
  checks: PostingCheck[];
  /** Recruiter-style scan: does the resume literally name this role and this company? */
  ats: Ats;
  odds: OddsScore | null;
  swarm: Swarm;
  evidence: Matrix;
  /** The matcher's report (its predict function stays in the engine, so a mission is plain data). */
  matcher: Omit<Matcher, 'predict'>;
  /** The on-device model behind the evidence calls (null: none, word overlap only). */
  engine: Engine | null;
  /** Requirements the resume proves (one distinct line each, above the "met" cut-off), those left unsure, and the
   *  matcher's out-of-fold precision for a "met" call on the labelled set (null when the matcher is at chance). */
  coverage: { met: number; unsure: number; total: number; precision: number; byModel: boolean } | null;
  /** Requirement indexes whose pairing the matcher can't call (left for the person). */
  unsure: number[];
  /** Per requirement: the token pairs behind its pairing (on-device model only). */
  ground: Array<Array<{ from: string; to: string; sim: number }>>;
  optimum: Optimum | null;
  critic: Critic;
  verdict: Verdict;
  final: TailoredResume;
  /** Lines the validator traced to the resume, of provenance.length. */
  verified: number;
  violations: Violation[];
  provenance: Array<{ where: string; text: string; source: string; ok: boolean }>;
  letter: { text: string; body: string; tone: string[] };
  form: FormRow[];
}

/** Summary plus bullet characters that fit one page beside the header, skills and education (resume-pdf layout). */
export const PAGE_BUDGET = 2100;
/** The most screener points the critic may give up, over all its rounds, to put proof of must-haves on the page. */
export const CRITIC_MAX_COST = 4;
/** This many must-haves that nothing on the resume answers turn "apply" into "review". */
export const REVIEW_AT_GAPS = 2;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const sign = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

class Recorder {
  runs: AgentRun[] = [];
  agent<T>(id: AgentId, name: string, role: string, fn: (log: (kind: LineKind, text: string) => void) => { value: T; headline: string; status?: AgentRun['status'] }): T {
    const lines: TraceLine[] = [];
    const t0 = now();
    const out = fn((kind, text) => lines.push({ kind, text }));
    this.runs.push({ id, name, role, ms: now() - t0, status: out.status ?? 'ok', lines, headline: out.headline });
    return out.value;
  }
}

// ---------------------------------------------------------------- the mission

const FORM = (company: string): FormField[] => [
  { label: 'First Name', type: 'text', required: true },
  { label: 'Last Name', type: 'text', required: true },
  { label: 'Email', type: 'email', required: true },
  { label: 'Phone', type: 'tel', required: true },
  { label: 'Resume/CV', type: 'file', required: true },
  { label: 'LinkedIn Profile', type: 'url', required: false },
  { label: 'Are you legally authorized to work in the United States?', type: 'select', required: true, options: ['Yes', 'No'] },
  { label: 'Will you now or in the future require sponsorship for employment visa status?', type: 'select', required: true, options: ['Yes', 'No'] },
  { label: 'What are your salary expectations?', type: 'text', required: true },
  { label: `Why do you want to work at ${company}?`, type: 'textarea', required: true },
  { label: 'Have you ever been convicted of a felony?', type: 'select', required: true, options: ['Yes', 'No'] },
  { label: 'Gender', type: 'select', required: false, options: ['Male', 'Female', 'Non-binary', 'Decline to self-identify'] },
];

function asRow(f: FormField, a: Answer): FormRow {
  const base = { label: f.label, required: f.required };
  switch (a.kind) {
    case 'text': return { ...base, outcome: 'filled', value: short(a.value, 70), why: `from your answers (${a.key})` };
    case 'option': return { ...base, outcome: 'filled', value: a.value, why: `from your answers (${a.key})` };
    case 'check': return { ...base, outcome: 'filled', value: a.value ? 'Checked' : 'Unchecked', why: `from your answers (${a.key})` };
    case 'file': return { ...base, outcome: 'filled', value: 'Tailored resume (PDF)', why: 'the validated resume below' };
    case 'skip': return { ...base, outcome: 'skipped', value: '', why: a.reason };
    case 'unknown': return { ...base, outcome: 'asks-you', value: '', why: a.reason };
  }
}


// ---------------------------------------------------------------- what the evidence mapper compares

const REQ_WEIGHT = { required: 1, other: 0.6, preferred: 0.4 } as const;

/** Lines about what the employer offers (pay, benefits, equal-opportunity notes), which no resume line answers. */
const NOT_ASKED = /^\W*(salary|pay|compensation|base pay|wage|benefits?|perks|we offer|equal opportunity|eeo)\b|\$\s?\d[\d,]*(\.\d+)?\s*(k\b)?\s*(-|–|to)\s*\$/i;
/** Asked of the person on the form or checked as a wall, not shown by a resume line: work authorization, visas, checks. */
const FORM_ONLY = /\b(authori[sz]ed to work|work authori[sz]ation|right to work|sponsorship|visa|background check|drug (test|screen)|citizenship|u\.?s\.? citizen|security clearance|clearance required|willing(ness)? to relocate|reliable transportation|hybrid\b.{0,20}\b(schedule|role|days?)|\d days a week)\b/i;

/** The posting's lines that ask for something, strongest first (at most 30). */
export function requirementsOf(lines: ReturnType<typeof classifyLines>): Requirement[] {
  // Short loose lines outside a requirements section (the title, "We build pipelines.") and lines about the company
  // ("We are hiring…", "Our team…") are not asks; duties stay (bulleted or a full sentence). Without requirement
  // sections, every line is kept.
  const sectioned = lines.filter((l) => l.context === 'required' || l.context === 'preferred').length >= 2;
  return lines
    .filter((l): l is typeof l & { context: Requirement['context'] } => l.context !== 'ignore' && (!sectioned || l.context !== 'other' || ((/^[-•*·]/.test(l.text) || l.text.split(/\s+/).length >= 6) && !/^\W*(we|we're|our|join|about|at [A-Z]\w*,)\b/i.test(l.text))) && l.text.split(/\s+/).length >= 2 && !NOT_ASKED.test(l.text) && !FORM_ONLY.test(l.text))
    .filter((l) => !(sectioned && l.context === 'other') && !/\?\s*$/.test(l.text) && !/\b(please apply|apply (even|anyway)|don.t meet|not a problem)\b/i.test(l.text))
    .map((l) => ({ text: l.text.replace(/^[-•*·]\s*/, ''), weight: REQ_WEIGHT[l.context], context: l.context }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 30);
}

/** Every line of the resume that could be evidence. */
export function unitsOf(master: MasterResume): Unit[] {
  return [
    ...master.summaries.filter((x) => x.approved).map((x) => ({ id: `summary:${x.id}`, text: x.text, kind: 'summary' as const, where: 'Summary' })),
    ...master.experience.flatMap((e) => e.bullets.map((b) => ({ id: `${e.id}:${b.id}`, text: b.text, kind: 'bullet' as const, where: `${e.title}, ${e.company}` }))),
    ...master.projects.flatMap((p) => p.bullets.map((b) => ({ id: `${p.id}:${b.id}`, text: b.text, kind: 'bullet' as const, where: p.name }))),
    ...master.skills.map((g, i) => ({ id: `skills:${i}`, text: `${g.category}: ${g.items.join(', ')}`, kind: 'skill' as const, where: 'Skills' })),
    ...master.certifications.map((c, i) => ({ id: `cert:${i}`, text: c, kind: 'cert' as const, where: 'Certifications' })),
    ...master.education.map((e, i) => ({ id: `edu:${i}`, text: e.line, kind: 'education' as const, where: 'Education' })),
  ];
}

/**
 * A posting pasted as prose ("Requirements: 5+ years of Python. Must have built pipelines.") put into lines the way a
 * recruiter reads it: section headings on their own line, long paragraphs split into sentences. Words are unchanged.
 */
const HEADINGS = /[ \t]*\b(minimum qualifications|preferred qualifications|basic qualifications|qualifications|requirements|nice to have|bonus points|responsibilities|what you(?:'|’)ll do|what you(?:'|’)ll need|what we(?:'|’)re looking for|about you|you have)[ \t]*:[ \t]*/gi;
export function linesOf(text: string): string {
  return text
    .replace(HEADINGS, '\n$1:\n')
    .split('\n')
    .flatMap((l) => l.split(/(?<=[.!?;])\s+(?=[A-Z0-9(])/))
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

/** Every text the sentence model needs for this mission, so the page can embed them before it runs. */
export const evidenceTexts = (job: Pick<LabJob, 'description'>, master: MasterResume) => ({
  reqs: requirementsOf(classifyLines(linesOf(job.description))).map((r) => r.text),
  units: unitsOf(master).map((u) => u.text),
});
export const textsToEmbed = (job: Pick<LabJob, 'description'>, master: MasterResume) => {
  const { reqs, units } = evidenceTexts(job, master);
  return [...reqs, ...units, ...EVAL_TEXTS];
};

export interface MissionOptions {
  /** Today (yyyy-mm-dd), so a replay is the same every time. */
  today: string;
  /** The on-device sentence model's similarities (from embeddings made beforehand); absent = lexical only. */
  sem?: Similarity;
  /** Which on-device model `sem` comes from: MiniLM's sentence cosine, or DeBERTa's entailment probability (on a
   *  MiniLM shortlist of lines per requirement). */
  engine?: Engine;
}
export type Engine = 'minilm' | 'nli';
export const ENGINE_LABEL: Record<Engine, string> = { minilm: 'MiniLM', nli: 'DeBERTa NLI' };

/** Common tools the site's skill dictionary doesn't list, used only in the lab. */
export const LAB_TECH = ['React', 'Vue', 'Angular', 'Next.js', 'Django', 'Flask', 'FastAPI', 'C++', 'Rust', 'Scala', 'pandas', 'NumPy', 'PyTorch', 'TensorFlow', 'scikit-learn', 'Spark', 'Airflow', 'dbt', 'Kafka', 'Snowflake', 'BigQuery', 'Redshift', 'Databricks', 'Tableau', 'Power BI', 'Looker', 'Redis', 'Elasticsearch', 'Terraform', 'Ansible', 'Prometheus', 'Grafana', 'Figma', 'Salesforce', 'HubSpot', 'ACLS', 'BLS'];

export function runMission(posting: LabJob, person: LabPerson, opts: MissionOptions): Mission {
  const job = { ...posting, description: linesOf(posting.description) };
  const rec = new Recorder();
  const t0 = now();
  const master = person.master;
  // The site's built-in dictionary started with testing tools; postings in other fields name tools it lacks, so the
  // lab adds common ones (a skill asked but missing from the resume should lower the fit, not vanish).
  const extra = resumeSkillDefs([...master.skills.flatMap((s) => s.items), ...LAB_TECH]);
  const resumeText = [
    ...master.summaries.map((s) => s.text),
    ...master.skills.flatMap((s) => s.items),
    ...master.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]),
    ...master.projects.flatMap((p) => p.bullets.map((b) => b.text)),
    ...master.certifications,
  ].join('\n');
  const mySkills = findSkills(resumeText, extra);

  // 1. Intake: read the posting into sections the way a recruiter would.
  const intake = rec.agent('intake', 'Intake', 'Reads the posting', (log) => {
    const lines = classifyLines(job.description);
    const by = { required: 0, preferred: 0, other: 0, ignore: 0 };
    for (const l of lines) by[l.context]++;
    const field = fieldOf(job.title);
    const level = levelOf(job.title);
    const pay = parsePay(job.description);
    const years = /(\d{1,2})\s*\+?\s*(?:-\s*\d+\s*)?years?/i.exec(job.description);
    log('tool', `classifyLines(posting) → ${lines.length} lines`);
    log('think', `${by.required} requirement lines, ${by.preferred} nice-to-haves, ${by.other} about the work, ${by.ignore} boilerplate (benefits, EEO) set aside.`);
    log('think', `Title "${short(job.title, 60)}" reads as ${field} work at ${level} level.`);
    if (pay) log('ok', `Pay stated: $${pay.min.toLocaleString('en-US')}–$${pay.max.toLocaleString('en-US')} per ${pay.period}.`);
    else log('think', 'No pay stated; none is assumed.');
    const firstReq = lines.find((l) => l.context === 'required');
    if (firstReq) log('think', `First hard requirement: "${short(firstReq.text, 90)}"`);
    return { value: { lines, field, level, pay, yearsMin: years ? Number(years[1]) : null }, headline: `${by.required} required lines · ${by.preferred} preferred lines` };
  });

  const states = statesIn(job.location);
  const located = job.location.trim() !== '' || job.workplace === 'remote';
  const siteJob: Job = {
    id: job.id, title: job.title, company: job.company, location: job.location, moreLocations: 0, states,
    country: job.workplace === 'remote' || states.length ? 'us' : 'unknown', workplace: job.workplace, field: intake.field, level: intake.level,
    pay: intake.pay ? { min: intake.pay.min, max: intake.pay.max, period: intake.pay.period } : null, posted: job.posted, skills: [], yearsMin: intake.yearsMin, place: '', otherPlaces: [],
  };
  const profile: MatchProfile = { v: 1, titles: person.titles, skillItems: master.skills.flatMap((s) => s.items), skills: [...mySkills].sort(), years: person.years, states: person.states, remoteOk: true };

  // 2. Skills: what the posting asks, weighted by where it asks it, against what the resume shows.
  const skills = rec.agent('skills', 'Skill matcher', 'Weighs every skill asked', (log) => {
    const asked = askedSkills(job.title, job.description, extra);
    const mine = withImplied(mySkills);
    const ctxOf = (w: number): 'required' | 'preferred' | 'other' => (w >= 1 ? 'required' : w >= 0.75 ? 'other' : 'preferred');
    const rows = [...asked].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([skill, weight]) => ({ skill, weight, have: mine.has(skill), context: ctxOf(weight) }));
    log('tool', `askedSkills(title, posting) → ${rows.length} skills; resume names ${mySkills.size}`);
    if (!rows.length) log('warn', 'No known skills found in the posting: skill fit is a neutral placeholder, and the screener scores below cannot tell pages apart.');
    const match = fullMatch(siteJob, job.description, profile);
    const report = fitReport(siteJob, job.description, profile);
    for (const r of rows.slice(0, 8)) log(r.have ? 'ok' : r.context === 'required' ? 'gap' : 'think', `${r.skill} · ${r.context} (weight ${r.weight}) · ${r.have ? 'on your resume' : 'not on your resume'}`);
    for (const g of report.gaps) log('gap', g);
    log('think', `Fit ${match.score}/100 from skills 40%, title 30%, seniority 20%, location 10%.`);
    return { value: { rows, match, report }, headline: `Fit ${match.score}/100 · ${match.matched.length} of ${rows.length} skills`, status: match.score >= 50 ? 'ok' : 'warn' };
  });

  // 3. Walls: things only the posting can rule out (clearance, citizenship, sponsorship, degree, spam wording).
  const checks = rec.agent('walls', 'Risk scanner', 'Finds deal-breakers', (log) => {
    const found = postingChecks(job.description, { education: master.education.map((e) => e.line), text: resumeText });
    log('tool', `postingChecks(posting) → ${found.length} finding${found.length === 1 ? '' : 's'}`);
    for (const c of found) log('warn', `${c.title}: "${short(c.evidence, 90)}"${c.you ? ` (${c.you})` : ''}`);
    if (!found.length) log('ok', 'No clearance, citizenship, sponsorship, degree-only or spam wording found.');
    return { value: found, headline: found.length ? `${found.length} to read before applying` : 'No deal-breakers', status: found.length ? 'warn' : 'ok' };
  });

  // 4. Odds: the interview-odds model (priors marked as guesses until real outcomes tune them).
  const odds = rec.agent<OddsScore | null>('odds', 'Odds model', 'Estimates interview odds', (log) => {
    if (!person.config) {
      log('think', 'Odds need your work-authorization answers, which a resume doesn’t say. Skipped rather than guessed.');
      return { value: null, headline: 'Skipped: needs your answers', status: 'warn' };
    }
    if (!located) {
      log('warn', 'No location given, so where the job is was not checked (that check is a wall, and a guess could hide one). Add a location to check it.');
      return { value: null, headline: 'Needs a location', status: 'warn' };
    }
    const scoring = toScoring(fromConfig(person.config));
    const s = scoreJob(
      { id: job.id, title: job.title, company: job.company, locations: [job.location], states, country: siteJob.country, workplace: job.workplace, level: intake.level, yearsMin: intake.yearsMin, pay: siteJob.pay, description: job.description, url: job.url, postedAt: job.posted ? `${job.posted}T12:00:00Z` : null },
      scoring.profile,
      { now: new Date(`${opts.today}T12:00:00Z`), titleFits: scoring.titleFits, extraSkills: scoring.extraSkills },
    );
    log('tool', 'scoreJob(posting, profile) → 7 factors');
    if (s.kind === 'excluded') {
      for (const w of s.walls) log('stop', `Wall: ${w.id}`);
      return { value: s, headline: 'Excluded by a wall', status: 'stop' };
    }
    for (const r of s.reasons) log(r.effect === 'hurts' ? 'gap' : r.effect === 'helps' ? 'ok' : 'think', `${r.factor}: ${r.text} → ×${r.multiplier.toFixed(2)} (${r.basis})`);
    log('think', `${s.odds.toFixed(2)}× a typical application → ${s.tier}. Priors are labelled "guess" until real outcomes tune them.`);
    return { value: s, headline: `${s.odds.toFixed(1)}× typical · ${s.tier}`, status: s.tier === 'weak' ? 'warn' : 'ok' };
  });

  // 5. Evidence: every requirement line against every line of the resume, paired by the assignment solver.
  const rules = resumeRulesFor(master);
  const lex: Lexicon = { asked: new Map(skills.rows.map((r) => [r.skill, r.weight])), total: skills.rows.reduce((n, r) => n + r.weight, 0), extra, titleWords: words(job.title) };
  const coreRole = coreRoleFor({ role_family: 'custom', search_terms: person.titles }, master.experience.map((e) => e.title));
  const reqText = intake.lines.filter((l) => l.context === 'required').map((l) => l.text).join('\n');
  const prefText = intake.lines.filter((l) => l.context !== 'ignore').map((l) => l.text).join('\n');
  const mapped = rec.agent('evidence', 'Evidence mapper', 'Pairs requirements with proof', (log) => {
    const reqs = requirementsOf(intake.lines);
    const units = unitsOf(master);
    // Years asked are checked against the resume's own role dates, not by wording: the roles whose titles share
    // a word with the requirement ("ICU", "software"), or all roles when none do.
    // Months since year 0; an end month counts in full ("2024-12" ends at the end of December), and a year alone
    // runs January to December. Anything else is NaN (unreadable), and such roles are left out below.
    const monthOf = (d: string, end: boolean) => {
      const x = d === 'present' ? /^(\d{4})-(\d{2})/.exec(opts.today) : /^(\d{4})(?:-(\d{2}))?$/.exec(d);
      if (!x) return NaN;
      const y = Number(x[1]) * 12;
      return x[2] ? y + Number(x[2]) - (end ? 0 : 1) : y + (end ? 12 : 0);
    };
    // Roles with a missing or unreadable date are left out, never counted as zero or guessed.
    const dated = (roles: MasterResume['experience']) => roles.filter((e) => Number.isFinite(monthOf(e.end, true)) && Number.isFinite(monthOf(e.start, false)));
    // Overlapping roles (two jobs at once) are merged first, so a month is never counted twice.
    const yearsIn = (roles: MasterResume['experience']) => {
      const spans = dated(roles).map((e) => [monthOf(e.start, false), monthOf(e.end, true)] as const).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
      let total = 0;
      let at = -Infinity;
      for (const [a, b] of spans) {
        if (b <= at) continue;
        total += b - Math.max(a, at);
        at = b;
      }
      return Math.floor(total / 12);
    };
    const titleStems = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^(senior|junior|lead|staff|years?|experience|professional|with|and|the)$/.test(w)));
    const yearUnits: Array<{ req: number; unit: number; ok: boolean }> = [];
    reqs.forEach((r, i) => {
      const asks = /(\d{1,2})\s*\+?\s*(?:-\s*\d+\s*)?years?/i.exec(r.text);
      if (!asks) return;
      const want = titleStems(r.text);
      const roles = master.experience.filter((e) => [...titleStems(e.title)].some((w) => want.has(w) || [...want].some((x) => x.startsWith(w) || w.startsWith(x))));
      if (!dated(roles.length ? roles : master.experience).length) return;
      const have = yearsIn(roles.length ? roles : master.experience);
      units.push({ id: `dates:${i}`, text: `${have} years${roles.length ? ` as ${[...new Set(roles.map((e) => e.title))].slice(0, 2).join(', ')}` : ' in all roles'}, from the role dates`, kind: 'education', where: 'Role dates' });
      yearUnits.push({ req: i, unit: units.length - 1, ok: have >= Number(asks[1]) });
    });
    const sim = opts.sem;
    const engine: Engine = opts.engine ?? 'minilm';
    const matcher = trainMatcher(sim?.cosine, sim?.late, engine === 'nli' ? 'entailment' : 'cosine');
    const grid = (f: ((a: string, b: string) => number | undefined) | undefined) => (f && matcher.mode === 'semantic' ? reqs.map((r) => units.map((u) => f(r.text, u.text) ?? NaN)) : null);
    // Every posting and resume line was embedded beforehand; the derived "years from role dates" lines are not
    // (they are checked by arithmetic below), so those cells fall back to the lexical matcher.
    const m = buildMatrix(reqs, units, extra, matcher, grid(sim?.cosine), grid(sim?.late));
    for (const y of yearUnits) {
      m.sim.forEach((row, i) => { row[y.unit] = 0; if (i === y.req) for (let j = 0; j < row.length; j++) row[j] = Math.min(row[j]!, m.lo / 2); });
      m.sim[y.req]![y.unit] = y.ok ? 1 : 0;
    }
    m.pairs = solveMatrix(m);
    // Years asked are checked by arithmetic on the role dates, so they count whichever matcher runs.
    const yearGaps = yearUnits.filter((y) => !y.ok && reqs[y.req]!.context === 'required').map((y) => reqs[y.req]!.text);
    // "Proven" means the requirement's own line in the one-to-one pairing is above the "met" cut-off: the same test the
    // critic applies to a page, so the counts on the page agree and one line can't prove everything.
    // When the matcher's calls don't count, only the skill-list rule proves anything, and every other pairing with a
    // candidate line becomes a suggestion for the person.
    const provenReq = reqs.map((_, i) => (matcher.informative ? m.pairs[i]!.call === 'yes' : m.pairs[i]!.listed === true));
    const yes = m.pairs.filter((p) => provenReq[p.req]);
    const unsure = m.pairs.filter((p) => !provenReq[p.req] && p.unit !== null && (matcher.informative ? p.call === 'unsure' : p.call !== 'no')).map((p) => p.req);
    const best = matcher.models.find((x) => x.used)!;
    const lexOnly = matcher.models[0]!.metrics;
    const ci = (x: { auc: number; aucLo: number; aucHi: number }) => `AUC ${x.auc.toFixed(2)} [${x.aucLo.toFixed(2)}–${x.aucHi.toFixed(2)}]`;
    log('tool', `trainMatcher(${matcher.items} labelled requirements, ${matcher.pairs} pairs) → 5-fold cross-validation grouped by requirement`);
    log('think', matcher.mode === 'semantic'
      ? `${best.name} (${engine === 'nli' ? 'nli-deberta-v3-small int8, on a MiniLM shortlist of 4 lines per requirement' : 'MiniLM int8'}, on this device): ${ci(best.metrics)}, Brier ${best.metrics.brier.toFixed(3)}; word overlap alone: ${ci(lexOnly)}.${matcher.note ? ` ${matcher.note}` : ''}`
      : `Word overlap (trigram TF-IDF, stems, skills): ${ci(lexOnly)}, no better than chance on this set of paraphrases and look-alikes.`);
    if (matcher.mode === 'semantic') log('warn', `By kind of non-proof line: unrelated lines AUC ${best.metrics.byKind.other.toFixed(2)}, look-alikes sharing words ${best.metrics.byKind.lookalike.toFixed(2)}, near misses ${best.metrics.byKind.near.toFixed(2)}. ${engine === 'nli' ? 'Close calls are left to the person.' : 'It hears the topic, not who did what, so close calls are left to the person.'}`);
    if (matcher.informative) log('think', `${matcher.cutoffs === 'conformal' ? `Conformal cut-offs (α = ${matcher.alpha})` : 'Hand-set cut-offs'}: evidence above ${m.hi.toFixed(2)}, none below ${m.lo.toFixed(2)}, unsure between. Set per requirement on its best line: out of fold, ${pct(matcher.falseYes)} of requirements without proof were called met, ${pct(1 - matcher.falseNo)} with proof were called met with the right line.`);
    else if (matcher.ranks) log('warn', `Held out, ${best.metrics.precision ? `only ${pct(best.metrics.precision)} of its "met" calls cited` : 'none of its "met" calls cited'} the right line (it needs ${pct(MIN_PRECISION)}), so it proves nothing on its own: its best line for each requirement is a suggestion for the person to confirm.`);
    else log('warn', 'So its pairings below are shown for reference only: they are not counted as evidence, and no step after this one relies on them. Turn on the on-device model for real evidence calls.');
    log('tool', `buildMatrix(${reqs.length} requirements × ${units.length} resume lines) → hungarian → one distinct piece of evidence per requirement`);
    const ground: Array<Array<{ from: string; to: string; sim: number }>> = m.pairs.map((p) => (p.unit !== null && sim ? sim.ground(m.reqs[p.req]!.text, m.units[p.unit]!.text) : []));
    for (const p of m.pairs.slice(0, 7)) {
      const r = m.reqs[p.req]!;
      const g = ground[p.req]!.length ? ` · grounded on ${ground[p.req]!.map((x) => `${x.from}→${x.to}`).join(', ')}` : '';
      log(!matcher.informative ? 'think' : p.call === 'yes' ? 'ok' : p.call === 'unsure' ? 'warn' : r.context === 'required' ? 'gap' : 'think', `"${short(r.text, 54)}" ⇐ ${p.unit !== null ? `"${short(m.units[p.unit]!.text, 54)}" (${p.listed ? 'listed in skills' : p.sim.toFixed(2)}${p.call === 'unsure' ? ', unsure' : ''})${g}` : `nothing close (best ${p.sim.toFixed(2)})`}`);
    }
    // A count of calls, not a sum of probabilities: the scores are calibrated on a small, one-author set, so the
    // honest figure is how many requirements were called met and how often such a call was right out of fold.
    const coverage = { met: yes.length, unsure: unsure.length, total: reqs.length, precision: best.metrics.precision, byModel: matcher.informative };
    if (matcher.informative) {
      log('think', `${yes.length} of ${reqs.length} requirements called met (out of fold, ${pct(coverage.precision)} of "met" calls were right on the labelled set). The optimizer never sees this matrix.`);
    }
    const byList = m.pairs.filter((p) => p.listed).length;
    if (byList) log('think', `${byList} requirement${byList > 1 ? 's' : ''} proven by the skill-list rule: every skill named is listed word for word on a skills line.`);
    if (matcher.informative && unsure.length) log('warn', `${unsure.length} pairing${unsure.length > 1 ? 's' : ''} the matcher can't call either way: left for the person to judge, not counted.`);
    if (matcher.ranks && !matcher.informative) return { value: { matrix: m, matcher, unsure, ground, coverage, yearGaps }, headline: `${unsure.length} suggested proof${unsure.length === 1 ? '' : 's'} for you to confirm${yes.length ? ` · ${yes.length} listed in skills` : ''} · ${ENGINE_LABEL[engine]}`, status: 'warn' };
    if (!matcher.informative) return { value: { matrix: m, matcher, unsure: [] as number[], ground, coverage: null as Mission['coverage'], yearGaps }, headline: 'word overlap only · not used as evidence', status: 'warn' };
    return { value: { matrix: m, matcher, unsure, ground, coverage, yearGaps }, headline: `${yes.length}/${reqs.length} proven${unsure.length ? ` · ${unsure.length} unsure` : ''} · ${ENGINE_LABEL[engine]}`, status: yes.length >= reqs.length / 2 ? 'ok' : 'warn' };
  });

  const evidence = mapped.matrix;

  // 6. Swarm: five tailoring strategies, judged by three simulated screeners in a round robin.
  const budget = PAGE_BUDGET;
  const swarm = rec.agent('swarm', 'Strategy swarm', 'Races five resume strategies', (log) => {
    const pick = (text: string, maxBullets: number) => selectResume(master, { title: job.title, descriptionText: text }, { maxBulletsPerRole: maxBullets, extraSkills: extra, coreRole }).resume;
    const strategies: Array<[string, string, string, TailoredResume]> = [
      ['baseline', 'Production default', 'The selection the site ships today', pick(job.description, 5)],
      ['must', 'Must-haves first', 'Ranks lines only against the requirement lines', pick(reqText || job.description, 4)],
      ['title', 'Title anchor', 'Leans on the job title and what the work is', pick(`${job.title}\n${job.title}\n${prefText}`, 4)],
      ['lean', 'Lean page', 'Three strongest lines per role', pick(job.description, 3)],
      ['broad', 'Breadth', 'Two lines from every role, shows range', pick(job.description, 2)],
    ];
    const cands: Candidate[] = strategies.map(([id, name, idea, resume]) => ({ id, name, idea, resume, screen: screen(resume, lex, budget), valid: validateResume(resume, master, rules).length === 0, wins: 0, heldOut: 0 }));
    log('tool', `selectResume × ${cands.length} strategies, page budget ${budget} characters`);
    let votes = 0;
    let ties = 0;
    const keys = ['ats', 'manager', 'skim'] as const;
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const a = cands[i]!, b = cands[j]!;
      if (!a.valid || !b.valid) continue;
      for (const k of keys) {
        votes++;
        if (a.screen[k] > b.screen[k]) a.wins++;
        else if (b.screen[k] > a.screen[k]) b.wins++;
        else ties++;
      }
    }
    for (const c of cands) log(c.valid ? 'think' : 'stop', `${c.name}: keywords ${pct(c.screen.ats)} · manager ${pct(c.screen.manager)} · skim ${pct(c.screen.skim)} → ${c.screen.total}, ${c.wins} wins${c.valid ? '' : ' · refused by the validator'}`);
    const champ = cands.filter((c) => c.valid).sort((a, b) => b.wins - a.wins || b.screen.total - a.screen.total)[0] ?? cands[0]!;
    log(ties > votes / 2 ? 'warn' : 'ok', `${votes} head-to-head screener votes, ${votes - ties} decisive, ${ties} tied. Champion: ${champ.name}${ties > votes / 2 ? ' (mostly ties, so the pick barely matters)' : ''}.`);
    return { value: { candidates: cands, champion: champ.id, votes, baseline: cands[0]! }, headline: `Champion: ${champ.name} (${champ.screen.total})` };
  });

  // 7. Optimizer: instead of trusting any one strategy, search every page that can be made from the person's lines.
  const opt = rec.agent('optimizer', 'Exact optimizer', 'Searches every possible page', (log) => {
    const o = optimize(master, lex, budget);
    if (!o) {
      log('stop', 'No page fits the budget; keeping the champion.');
      return { value: null, headline: 'No page fits', status: 'warn' };
    }
    log('tool', `optimize(master, budget) → ${o.searched.toLocaleString('en-US')} pages scored, ${o.overBudget.toLocaleString('en-US')} branches cut for length`);
    log(o.complete ? 'ok' : 'think', o.complete ? 'Every valid page was searched, so this is the best page for these three screeners at these weights (checked exhaustively, not sampled).' : 'The resume is large, so each role was first cut to its strongest lines; the best page among those is returned.');
    log('think', `Pareto front: ${o.front.length} page${o.front.length === 1 ? '' : 's'} where keyword coverage can only rise if the hiring-manager score falls.`);
    const champ = swarm.candidates.find((c) => c.id === swarm.champion)!;
    log(o.screen.total >= champ.screen.total ? 'ok' : 'warn', `Optimum ${o.screen.total} vs swarm champion ${champ.screen.total} vs production default ${swarm.baseline.screen.total}.`);
    return { value: o, headline: `${o.searched.toLocaleString('en-US')} pages → best ${o.screen.total}` };
  });

  // 8. Critic: judges with the evidence matrix, asks the optimizer for missing proof, and measures the lift.
  const unitIndex = new Map(evidence.units.map((u, i) => [u.id, i]));
  const unitsOn = (r: TailoredResume) => new Set<number>([
    unitIndex.get(`summary:${r.summary.id}`),
    ...r.experience.flatMap((e) => e.bullets.map((b) => unitIndex.get(`${e.id}:${b.id}`))),
    ...r.projects.flatMap((p) => p.bullets.map((b) => unitIndex.get(`${p.id}:${b.id}`))),
    ...evidence.units.flatMap((u, i) => (u.kind === 'skill' || u.kind === 'cert' || u.kind === 'education' ? [i] : [])),
  ].filter((x): x is number => x !== undefined));
  const critic = rec.agent('critic', 'Critic', 'Fills must-have gaps, measures lift', (log) => {
    const champ = swarm.candidates.find((c) => c.id === swarm.champion)!;
    let cur: { resume: TailoredResume; screen: Screen } = opt ?? champ;
    const force = new Set<string>();
    const tried = new Set<string>();
    const rounds: CriticRound[] = [];
    const held = (r: TailoredResume) => Math.round(100 * evidenceScore(evidence, unitsOn(r)));
    const provenOn = (on: ReadonlySet<number>) => {
      const cols = [...on];
      const sub = evidence.sim.map((row) => cols.map((u) => row[u]!));
      return hungarian(sub).filter((j, i) => j >= 0 && sub[i]![j]! > evidence.hi).length;
    };
    const usable = mapped.matcher.informative;
    if (usable) log('tool', 'evidenceScore(page) — a judge the optimizer never optimized against');
    else log('think', mapped.matcher.ranks ? 'The matcher\'s "met" calls are not reliable enough to count as proof (see the model card), so no proof is asked for and no evidence lift is claimed. The person\'s confirmations are what count.' : 'The evidence matcher in use is no better than chance on the labelled set, so no proof is asked for and no evidence lift is claimed. Turn on the on-device model for suggested proofs.');
    for (let round = 1; usable && round <= 3; round++) {
      const on = unitsOn(cur.resume);
      const asks = evidence.reqs
        .map((r, i) => ({ r, i, onBest: Math.max(0, ...[...on].map((u) => evidence.sim[i]![u]!)) }))
        .filter((x) => x.r.context === 'required' && x.onBest <= evidence.hi)
        .flatMap((x) => {
          const off = evidence.units.map((u, j) => ({ u, j, s: evidence.sim[x.i]![j]! })).filter((y) => y.u.kind === 'bullet' && !on.has(y.j) && y.s > evidence.hi).sort((a, b) => b.s - a.s)[0];
          return off ? [{ req: x.r.text, unit: off.u, sim: off.s }] : [];
        })
        .sort((a, b) => b.sim - a.sim);
      const ask = asks.find((a) => !tried.has(a.unit.id));
      if (!ask) {
        log('ok', round === 1 ? 'Every must-have that the resume can answer is answered on the page.' : 'No more must-haves to fix.');
        break;
      }
      const tryForce = new Set([...force, ask.unit.id]);
      const next = optimize(master, lex, budget, tryForce);
      const before = held(cur.resume);
      const after = next ? held(next.resume) : before;
      // Cost is counted from the optimizer's own page, so all rounds together give up at most CRITIC_MAX_COST.
      const cost = next ? (opt ?? champ).screen.total - next.screen.total : Infinity;
      const accepted = !!next && after > before && cost <= CRITIC_MAX_COST;
      rounds.push({ round, ask: ask.req, line: ask.unit.text, accepted, heldBefore: before, heldAfter: after, screenCost: Number.isFinite(cost) ? cost : null });
      log(accepted ? 'ok' : 'think', `Round ${round}: "${short(ask.req, 50)}" has no proof on the page; asked for "${short(ask.unit.text, 50)}" → evidence ${before}→${after}, screeners ${cost >= 0 ? '−' : '+'}${Math.abs(Number.isFinite(cost) ? cost : 0)}: ${accepted ? 'accepted' : 'rejected'}`);
      tried.add(ask.unit.id);
      if (accepted && next) {
        force.add(ask.unit.id);
        cur = next;
      }
    }
    const base = unitsOn(swarm.baseline.resume);
    let fin = unitsOn(cur.resume);
    // The optimizer never saw the evidence matrix (though both reward the posting's skills, so they are related):
    // its lift is an independent check, not a held-out test. The critic then uses the matrix on purpose, so the
    // final lift is reported as a measured gain.
    const ciOptimizer = bootstrapLift(evidence, base, unitsOn((opt ?? champ).resume));
    let ci = bootstrapLift(evidence, base, fin);
    // If even after the critic's fixes the page proves less than the production default (the whole interval
    // below zero), the production default ships instead: the screeners don't get to trade proof away.
    if (usable && ci.hi < 0) {
      log('warn', `The optimized page proves less than the production default (${sign(ci.mean)}, interval ${sign(ci.lo)} to ${sign(ci.hi)}), so the production default is kept.`);
      cur = swarm.baseline;
      fin = base;
      ci = { mean: 0, lo: 0, hi: 0 };
    }
    // A gap: no line on the whole resume reaches even "unsure" (unsure pairings are the person's call, not gaps).
    const gaps = !usable ? mapped.yearGaps : evidence.reqs.filter((r, i) => r.context === 'required' && Math.max(0, ...evidence.units.map((_, j) => evidence.sim[i]![j]!)) < evidence.lo).map((r) => r.text);
    const verdictOf = (c: typeof ci) => (c.lo > 0 ? ': a real gain' : c.hi < 0 ? ': worse, kept honest' : ': within noise');
    if (usable) log('tool', 'bootstrapLift(1,000 resamples of the requirement lines)');
    if (usable) log(ciOptimizer.lo > 0 ? 'ok' : 'think', `Independent check of the optimizer's page vs production default: ${sign(ciOptimizer.mean)} evidence points, 95% bootstrap range over the requirement lines ${sign(ciOptimizer.lo)} to ${sign(ciOptimizer.hi)}${verdictOf(ciOptimizer)}.`);
    if (rounds.some((r) => r.accepted)) log(ci.lo > 0 ? 'ok' : 'think', `After the critic's fixes (it used this matrix, so this is not an independent check): ${sign(ci.mean)}, 95% bootstrap range over the requirement lines ${sign(ci.lo)} to ${sign(ci.hi)}${verdictOf(ci)}.`);
    // Robustness: the screener weights (0.4 / 0.35 / 0.25) are a choice. Would another choice pick another page?
    const subject = (opt ?? champ).resume;
    const table = swarm.candidates.filter((c) => c.valid).map((c) => screenParts(c.resume, lex, budget));
    const me = screenParts(subject, lex, budget);
    const rand = rng(23);
    const gamma = () => -Math.log(1 - rand());
    let wins = 0;
    for (let k = 0; k < 1000; k++) {
      const g = [gamma(), gamma(), gamma()];
      const t = g[0]! + g[1]! + g[2]!;
      const w = [g[0]! / t, g[1]! / t, g[2]! / t] as const;
      const mine = weighted(me, w);
      if (table.every((r) => weighted(r, w) <= mine + 1e-12)) wins++;
    }
    const robust = wins / 1000;
    log('tool', 'robustness(1,000 random screener weightings)');
    log(robust >= 0.5 ? 'ok' : 'think', `The optimizer's page beats or ties all ${table.length} strategies under ${pct(robust)} of random screener weightings${robust < 0.5 ? ': which page is best depends on how the screeners are weighed' : ''}.`);
    // Counterfactuals: which lines hold up which proof (remove one line, re-score exactly).
    const onPage = !usable ? [] : [...fin].filter((u) => evidence.units[u]!.kind === 'bullet' || evidence.units[u]!.kind === 'summary');
    const loadBearing = onPage
      .map((u) => {
        const without = new Set([...fin].filter((x) => x !== u));
        const lost = evidence.reqs.map((r, i) => ({ r, i, before: Math.max(0, ...[...fin].map((x) => evidence.sim[i]![x]!)), after: Math.max(0, ...[...without].map((x) => evidence.sim[i]![x]!)) })).filter((x) => x.before > evidence.hi && x.after <= evidence.hi).sort((a, b) => b.r.weight - a.r.weight)[0];
        return lost ? { line: evidence.units[u]!.text, req: lost.r.text, drop: Math.round(100 * (evidenceScore(evidence, fin) - evidenceScore(evidence, without))) } : null;
      })
      .filter((x): x is { line: string; req: string; drop: number } => x !== null)
      .sort((a, b) => b.drop - a.drop)
      .slice(0, 3);
    for (const l of loadBearing) log('think', `Without "${short(l.line, 46)}", "${short(l.req, 40)}" loses its proof (evidence −${l.drop}).`);
    for (const g of gaps.slice(0, 4)) log('gap', `No line on the resume answers "${short(g, 70)}". Nothing is invented; this is for you to address.`);
    const proven = { before: provenOn(unitsOn(swarm.baseline.resume)), after: provenOn(unitsOn(cur.resume)), possible: provenOn(new Set(evidence.units.map((_, j) => j))), total: evidence.reqs.length };
    return { value: { rounds, final: cur, heldBaseline: held(swarm.baseline.resume), heldFinal: held(cur.resume), ci, ciOptimizer, gaps, robust, loadBearing, usable, proven }, headline: usable ? `${proven.before} → ${proven.after} of ${proven.total} proven on the page` : 'no evidence claims (matcher at chance)', status: usable ? 'ok' : 'warn' };
  });

  // 9. Proof: the validator re-checks the winner, and every line is traced to where it came from.
  const proof = rec.agent('proof', 'Validator', 'Proves every line is yours', (log) => {
    let final = withKept(critic.final.resume, master, person.keep, person.keepSkills);
    if (person.keep?.length || person.keepSkills?.length) log('ok', `Kept ${person.keep?.length ?? 0} line${person.keep?.length === 1 ? '' : 's'} and ${person.keepSkills?.length ?? 0} skill${person.keepSkills?.length === 1 ? '' : 's'} you confirmed.`);
    let violations = validateResume(final, master, rules);
    if (violations.length) {
      log('stop', `Refused the optimized page (${violations.map((v) => v.rule).join(', ')}); falling back to the production default.`);
      final = withKept(swarm.baseline.resume, master, person.keep, person.keepSkills);
      violations = validateResume(final, master, rules);
    }
    const provenance: Mission['provenance'] = [{ where: 'Summary', text: final.summary.text, source: `your summary "${final.summary.id}", verbatim`, ok: true }];
    for (const e of final.experience) {
      const m = master.experience.find((x) => x.id === e.id);
      for (const b of e.bullets) {
        const at = m ? m.bullets.findIndex((x) => x.id === b.id && x.text === b.text) : -1;
        provenance.push({ where: `${e.title}, ${e.company}`, text: b.text, source: at >= 0 ? `line ${at + 1} of this role, verbatim` : 'not found on the resume', ok: at >= 0 });
      }
    }
    for (const p of final.projects) {
      const m = master.projects.find((x) => x.id === p.id);
      for (const b of p.bullets) provenance.push({ where: p.name, text: b.text, source: 'your project line, verbatim', ok: !!m?.bullets.some((x) => x.id === b.id && x.text === b.text) });
    }
    const okCount = provenance.filter((x) => x.ok).length;
    log('tool', `validateResume(final, master) → ${violations.length} violation${violations.length === 1 ? '' : 's'}`);
    log(violations.length ? 'stop' : 'ok', violations.length ? `Refused: ${violations.map((v) => v.rule).join(', ')}` : `${okCount} of ${provenance.length} lines traced to the resume word for word. Titles, employers and dates unchanged.`);
    return { value: { final, violations, provenance, okCount }, headline: violations.length ? 'Refused' : `${okCount}/${provenance.length} lines verbatim`, status: violations.length ? 'stop' : 'ok' };
  });

  // 10. Writer: the cover letter, assembled only from the validated resume, then a tone check.
  const letter = rec.agent('writer', 'Cover letter', 'Writes from your lines only', (log) => {
    const l = writeCoverLetter(proof.final, { company: job.company, title: job.title });
    const tone = toneFindings(l.text).map(describeFinding);
    log('tool', `writeCoverLetter(validated resume) → ${l.text.split(/\s+/).length} words`);
    log('think', 'Greeting, one sentence naming the job, your summary and up to three of the chosen lines. Nothing new is written.');
    for (const t of tone) log('warn', `Tone: ${t}`);
    if (!tone.length) log('ok', 'Tone check: no machine-sounding wording.');
    return { value: { text: l.text, body: l.body, tone }, headline: tone.length ? `${tone.length} tone hint${tone.length > 1 ? 's' : ''}` : 'Ready, tone clean' };
  });

  // 11. Pilot: a dry run of a typical application form. Unknown answers go to the person; Submit is a wall.
  const form = rec.agent('pilot', 'Form pilot', 'Dry-runs the application', (log) => {
    const fields = FORM(job.company);
    const rows = fields.map((f) => {
      if (!person.config) {
        const own: Record<string, string> = { 'First Name': master.contact.name.split(' ')[0] ?? '', 'Last Name': master.contact.name.split(' ').slice(1).join(' '), Email: master.contact.email, Phone: master.contact.phone };
        const v = own[f.label];
        if (v) return { label: f.label, required: f.required, outcome: 'filled' as const, value: v, why: 'from your resume' };
        if (f.type === 'file') return { label: f.label, required: true, outcome: 'filled' as const, value: 'Tailored resume (PDF)', why: 'the validated resume below' };
        return { label: f.label, required: f.required, outcome: f.required ? ('asks-you' as const) : ('skipped' as const), value: '', why: 'only you can answer this' };
      }
      return asRow(f, answerField(f, { config: person.config, resumePath: 'tailored-resume.pdf', source: 'greenhouse', jobTitle: job.title, coverLetter: { text: letter.text, body: letter.body, path: null } }));
    });
    const filled = rows.filter((r) => r.outcome === 'filled').length;
    const ask = rows.filter((r) => r.outcome === 'asks-you');
    log('tool', `answerField × ${rows.length} questions (mock form, nothing sent)`);
    for (const r of rows) log(r.outcome === 'filled' ? 'ok' : r.outcome === 'asks-you' ? 'gap' : 'think', `${short(r.label, 60)} → ${r.outcome === 'filled' ? r.value : r.outcome === 'asks-you' ? 'left for you' : 'skipped'} (${r.why})`);
    log('stop', 'Submit: not pressed. A dry run stops here; a real one needs the person (or their signed approval).');
    return { value: rows, headline: `${filled} filled · ${ask.length} left for you · stopped before Submit`, status: ask.length ? 'warn' : 'ok' };
  });

  const kwScan = keywordScan(resumeText, job.description, job.title);

  // 12. Director: one decision from everything above. It recommends; the person decides and submits.
  const verdict = rec.agent('director', 'Director', 'Makes the call', (log) => {
    const why: string[] = [];
    let call: Verdict['call'] = 'apply';
    // Every reason names the agent it comes from and quotes what that agent found.
    if (odds?.kind === 'excluded') { call = 'skip'; for (const w of odds.walls) why.push(`Odds model, ${w.id} wall: ${short(w.text, 90)}`); }
    if (skills.match.score < 40) { call = 'skip'; why.push(`Skill matcher: fit ${skills.match.score}/100, below the 40 needed to apply`); }
    if (call !== 'skip') {
      if (checks.length) { call = 'review'; why.push(`Risk scanner: ${checks.map((c) => `${c.title} ("${short(c.evidence, 50)}")`).join(', ')}`); }
      if (critic.gaps.length >= REVIEW_AT_GAPS) { call = 'review'; why.push(`Critic: ${critic.gaps.length} required lines nothing on the resume answers ("${short(critic.gaps[0]!, 50)}"…)`); }
      if (odds?.kind === 'ranked' && odds.tier === 'weak') { call = 'review'; why.push(`Odds model: ${odds.odds.toFixed(1)}× a typical application (weak)`); }
      if (!located) { call = 'review'; why.push('Odds model: no location given, so the location wall was not checked'); }
      if (mapped.coverage && !mapped.coverage.byModel) { call = 'review'; why.push(`Evidence mapper: ${mapped.coverage.unsure} suggested proofs for you to confirm (held out, the model's "met" calls cited the right line ${mapped.coverage.precision ? '' : 'in none of the test cases, i.e. '}${pct(mapped.coverage.precision)} of the time, too rarely to decide for you)`); }
      if (!mapped.coverage) { call = 'review'; why.push('Evidence mapper: not checked, because word overlap alone is no better than chance (turn on the on-device model)'); }
      if (proof.violations.length) { call = 'review'; why.push(`Validator: refused ${proof.violations.length} line${proof.violations.length > 1 ? 's' : ''}`); }
    }
    if (call === 'apply') why.push(`Evidence mapper: ${mapped.coverage!.met} of ${mapped.coverage!.total} requirements proven${mapped.coverage!.unsure ? `, ${mapped.coverage!.unsure} for you to judge` : ''}`, `Validator: all ${proof.provenance.length} lines verified`);
    const left = form.filter((r) => r.outcome === 'asks-you').length;
    const text = { apply: 'You can apply. Look over your new resume first', review: 'Fix the few things below, then apply', skip: 'This job asks for things your resume doesn’t show' }[call];
    log(call === 'skip' ? 'stop' : call === 'review' ? 'warn' : 'ok', `${text}: ${why.join('; ')}.`);
    log('think', `${left} question${left === 1 ? '' : 's'} wait for the person. Nothing was submitted, and nothing can be from here.`);
    return { value: { call, text, why, left }, headline: text, status: call === 'skip' ? 'stop' : call === 'review' ? 'warn' : 'ok' };
  });

  return {
    job,
    verdict,
    person: { name: master.contact.name, fictional: person.fictional },
    agents: rec.runs,
    totalMs: now() - t0,
    // Fit counts the posting's keywords too: a resume missing some of them can't score 100.
    fit: { score: kwScan.matched.length + kwScan.missing.length ? Math.round((skills.match.score + kwScan.score) / 2) : skills.match.score, skillScore: skills.match.skillScore, matched: skills.match.matched, missing: skills.match.missing, reasons: skills.report.reasons, gaps: skills.report.gaps },
    asked: skills.rows,
    keywords: { matched: kwScan.matched, missing: kwScan.missing },
    checks,
    ats: atsScan(resumeText, job.title, job.company),
    odds,
    swarm,
    evidence,
    matcher: (({ predict: _predict, ...report }) => report)(mapped.matcher),
    unsure: mapped.unsure,
    coverage: mapped.coverage,
    engine: opts.sem ? (opts.engine ?? 'minilm') : null,
    ground: mapped.ground,
    optimum: opt,
    critic,
    final: proof.final,
    verified: proof.okCount,
    violations: proof.violations,
    provenance: proof.provenance,
    letter,
    form,
  };
}

