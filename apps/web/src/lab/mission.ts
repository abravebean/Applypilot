/**
 * Mission control: one job, one resume, eight agents, every step computed here with the same core rules the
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
import { findSkills, resumeSkillDefs, withImplied, type SkillDef } from '@applypilot/core/ranking/skills.ts';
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
}

export type LineKind = 'think' | 'tool' | 'ok' | 'warn' | 'gap' | 'stop';
export interface TraceLine { kind: LineKind; text: string }
export type AgentId = 'intake' | 'skills' | 'walls' | 'odds' | 'swarm' | 'proof' | 'writer' | 'pilot';
export interface AgentRun { id: AgentId; name: string; role: string; ms: number; status: 'ok' | 'warn' | 'stop'; lines: TraceLine[]; headline: string }

export interface Screen { ats: number; manager: number; skim: number; total: number }
export interface Candidate { id: string; name: string; idea: string; resume: TailoredResume; screen: Screen; valid: boolean; wins: number }
export interface Generation { n: number; best: number; tried: number; rejected: number; move: string }
export interface Swarm { candidates: Candidate[]; champion: string; generations: Generation[]; evolved: Candidate; baseline: Candidate; lift: number; votes: number }

export interface FormRow { label: string; required: boolean; outcome: 'filled' | 'asks-you' | 'skipped'; value: string; why: string }

export interface Mission {
  job: LabJob;
  person: { name: string; fictional: boolean };
  agents: AgentRun[];
  totalMs: number;
  fit: { score: number; matched: string[]; missing: string[]; reasons: string[]; gaps: string[] };
  asked: Array<{ skill: string; weight: number; have: boolean; context: 'required' | 'preferred' | 'other' }>;
  checks: PostingCheck[];
  odds: OddsScore | null;
  swarm: Swarm;
  final: TailoredResume;
  violations: Violation[];
  provenance: Array<{ where: string; text: string; source: string }>;
  letter: { text: string; tone: string[] };
  form: FormRow[];
}

/** Summary plus bullet characters that fit one page beside the header, skills and education (resume-pdf layout). */
export const PAGE_BUDGET = 2100;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const list = (xs: string[], n = 6) => (xs.length ? xs.slice(0, n).join(', ') + (xs.length > n ? ` +${xs.length - n}` : '') : 'none');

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

// ---------------------------------------------------------------- screeners (simulated, deterministic)

interface Lexicon { asked: Map<string, number>; total: number; extra: readonly SkillDef[]; titleWords: Set<string> }

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2));
const skillsIn = (text: string, lex: Lexicon) => [...withImplied(findSkills(text, lex.extra))].filter((s) => lex.asked.has(s));
const weightOf = (skills: Iterable<string>, lex: Lexicon) => [...new Set(skills)].reduce((n, s) => n + (lex.asked.get(s) ?? 0), 0);
const bulletsOf = (r: TailoredResume) => [...r.experience.flatMap((e) => e.bullets), ...r.projects.flatMap((p) => p.bullets)];
const chars = (r: TailoredResume) => r.summary.text.length + bulletsOf(r).reduce((n, b) => n + b.text.length, 0);

/** ATS keyword screen: share of the posting's weighted skills that experience lines (not just the skills list) show. */
function ats(r: TailoredResume, lex: Lexicon): number {
  if (!lex.total) return 0.5;
  return Math.min(1, weightOf(skillsIn([r.summary.text, ...bulletsOf(r).map((b) => b.text)].join('\n'), lex), lex) / lex.total);
}
/** Hiring manager: each line should be on topic and show a result; off-topic lines cost attention, too few lines read thin. */
function manager(r: TailoredResume, lex: Lexicon): number {
  const bs = bulletsOf(r);
  if (!bs.length) return 0;
  const each = bs.map((b) => (skillsIn(b.text, lex).length ? 1 : 0.35) * (/\d/.test(b.text) ? 1 : 0.75));
  // Six strong lines is a full story; fewer is thin, and each weak line beyond that dilutes the rest.
  return each.reduce((a, b) => a + b, 0) / Math.max(bs.length, 6);
}
/** Six-second skim: the summary, the newest title and the first line of each role. */
function skim(r: TailoredResume, lex: Lexicon): number {
  const top = [r.summary.text, ...r.experience.map((e) => e.bullets[0]?.text ?? '')].join('\n');
  const cover = lex.total ? Math.min(1, weightOf(skillsIn(top, lex), lex) / lex.total) : 0.5;
  const first = r.experience[0]?.title ?? '';
  const overlap = [...words(first)].filter((w) => lex.titleWords.has(w)).length / Math.max(1, lex.titleWords.size);
  return 0.7 * cover + 0.3 * Math.min(1, overlap * 1.5);
}
function screen(r: TailoredResume, lex: Lexicon, budget: number): Screen {
  const s = { ats: ats(r, lex), manager: manager(r, lex), skim: skim(r, lex) };
  // A half-empty page wastes the reader's one look; past the budget it would not fit one page.
  const fill = Math.min(1, chars(r) / (0.8 * budget));
  const total = Math.round(100 * (0.4 * s.ats + 0.35 * s.manager + 0.25 * s.skim) * (0.8 + 0.2 * fill));
  return { ...s, total };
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

export interface MissionOptions {
  /** Today (yyyy-mm-dd), so a replay is the same every time. */
  today: string;
  maxGenerations?: number;
}

export function runMission(job: LabJob, person: LabPerson, opts: MissionOptions): Mission {
  const rec = new Recorder();
  const t0 = now();
  const master = person.master;
  const extra = resumeSkillDefs(master.skills.flatMap((s) => s.items));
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
    return { value: { lines, field, level, pay, yearsMin: years ? Number(years[1]) : null }, headline: `${by.required} must-haves · ${by.preferred} nice-to-haves` };
  });

  const states = statesIn(job.location);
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
    const scoring = toScoring(fromConfig(person.config));
    const s = scoreJob(
      { id: job.id, title: job.title, company: job.company, locations: [job.location], states, country: siteJob.country, workplace: job.workplace, level: intake.level, yearsMin: intake.yearsMin, pay: siteJob.pay, description: job.description, url: job.url, postedAt: job.posted ? `${job.posted}T12:00:00Z` : null },
      scoring.profile,
      { now: new Date(`${opts.today}T12:00:00Z`), titleFits: scoring.titleFits, extraSkills: scoring.extraSkills },
    );
    log('tool', 'scoreJob(posting, profile) → 7 factors');
    if (s.kind === 'excluded') {
      for (const w of s.walls) log('stop', `Wall: ${w.id}${'text' in w ? ` (${String((w as { text?: string }).text ?? '')})` : ''}`);
      return { value: s, headline: 'Excluded by a wall', status: 'stop' };
    }
    for (const r of s.reasons) log(r.effect === 'hurts' ? 'gap' : r.effect === 'helps' ? 'ok' : 'think', `${r.factor}: ${r.text} → ×${r.multiplier.toFixed(2)} (${r.basis})`);
    log('think', `${s.odds.toFixed(2)}× a typical application → ${s.tier}. Priors are labelled "guess" until real outcomes tune them.`);
    return { value: s, headline: `${s.odds.toFixed(1)}× typical · ${s.tier}`, status: s.tier === 'weak' ? 'warn' : 'ok' };
  });

  // 5. Swarm: five tailoring strategies compete, the champion evolves line by line, all from the person's own lines.
  const rules = resumeRulesFor(master);
  const lex: Lexicon = { asked: new Map(skills.rows.map((r) => [r.skill, r.weight])), total: skills.rows.reduce((n, r) => n + r.weight, 0), extra, titleWords: words(job.title) };
  const coreRole = coreRoleFor({ role_family: 'custom', search_terms: person.titles }, master.experience.map((e) => e.title));
  const reqText = intake.lines.filter((l) => l.context === 'required').map((l) => l.text).join('\n');
  const prefText = intake.lines.filter((l) => l.context !== 'ignore').map((l) => l.text).join('\n');
  const swarm = rec.agent('swarm', 'Tailoring swarm', 'A/B tests resume variants', (log) => {
    const pick = (text: string, maxBullets: number) => selectResume(master, { title: job.title, descriptionText: text }, { maxBulletsPerRole: maxBullets, extraSkills: extra, coreRole }).resume;
    const baseRes = pick(job.description, 5);
    const budget = PAGE_BUDGET;
    const strategies: Array<[string, string, string, TailoredResume]> = [
      ['baseline', 'Production default', 'The same selection the site ships today', baseRes],
      ['must', 'Must-haves first', 'Ranks lines only against the requirement lines', pick(reqText || job.description, 4)],
      ['title', 'Title anchor', 'Leans on the job title and what the work is', pick(`${job.title}\n${job.title}\n${prefText}`, 4)],
      ['lean', 'Lean page', 'Three strongest lines per role, more white space', pick(job.description, 3)],
      ['broad', 'Breadth', 'Two lines from every role, shows range', pick(job.description, 2)],
    ];
    const cands: Candidate[] = strategies.map(([id, name, idea, resume]) => {
      const v = validateResume(resume, master, rules);
      return { id, name, idea, resume, screen: screen(resume, lex, budget), valid: v.length === 0, wins: 0 };
    });
    log('tool', `selectResume × ${cands.length} strategies · page budget ≈ ${budget} characters`);
    for (const c of cands) log(c.valid ? 'think' : 'stop', `${c.name}: ATS ${pct(c.screen.ats)} · manager ${pct(c.screen.manager)} · skim ${pct(c.screen.skim)} → ${c.screen.total}${c.valid ? '' : ' · rejected by validator'}`);

    // Round robin: in each pairing every simulated screener votes for the variant it scores higher.
    let votes = 0;
    const keys = ['ats', 'manager', 'skim'] as const;
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const a = cands[i]!, b = cands[j]!;
      if (!a.valid || !b.valid) continue;
      for (const k of keys) {
        votes++;
        if (a.screen[k] > b.screen[k]) a.wins++;
        else if (b.screen[k] > a.screen[k]) b.wins++;
      }
    }
    const ranked = cands.filter((c) => c.valid).sort((a, b) => b.wins - a.wins || b.screen.total - a.screen.total);
    const champ = ranked[0] ?? cands[0]!;
    log('ok', `Round robin: ${votes} screener votes. Champion: ${champ.name} (${champ.wins} wins).`);

    // Evolution: hill-climb from the champion. Moves only add, drop or swap the person's own lines.
    let cur = structuredClone(champ.resume);
    let curScore = screen(cur, lex, budget).total;
    const gens: Generation[] = [{ n: 0, best: curScore, tried: 0, rejected: 0, move: `start from ${champ.name}` }];
    const masterRoles = [...master.experience.map((e) => ({ id: e.id, bullets: e.bullets, kind: 'experience' as const })), ...master.projects.map((p) => ({ id: p.id, bullets: p.bullets, kind: 'projects' as const }))];
    const sectionOf = (r: TailoredResume, kind: 'experience' | 'projects', id: string) => (r[kind] as Array<{ id: string; bullets: Array<{ id: string; text: string }> }>).find((x) => x.id === id)!;
    const value = (text: string) => weightOf(skillsIn(text, lex), lex) + (/\d/.test(text) ? 0.3 : 0);
    for (let g = 1; g <= (opts.maxGenerations ?? 10); g++) {
      let best: { r: TailoredResume; s: number; move: string } | null = null;
      let tried = 0;
      let rejected = 0;
      const consider = (r: TailoredResume, move: string) => {
        tried++;
        if (validateResume(r, master, rules).length || chars(r) > budget) { rejected++; return; }
        const s = screen(r, lex, budget).total;
        if (s > curScore && (!best || s > best.s)) best = { r, s, move };
      };
      for (const m of masterRoles) {
        const sec = sectionOf(cur, m.kind, m.id);
        const used = new Set(sec.bullets.map((b) => b.id));
        const unused = m.bullets.filter((b) => !used.has(b.id));
        for (const b of unused) {
          if (sec.bullets.length < 5) {
            const r = structuredClone(cur);
            sectionOf(r, m.kind, m.id).bullets.push({ ...b });
            sectionOf(r, m.kind, m.id).bullets.sort((x, y) => value(y.text) - value(x.text));
            consider(r, `add "${short(b.text, 48)}"`);
          }
          for (const old of sec.bullets) {
            const r = structuredClone(cur);
            const s2 = sectionOf(r, m.kind, m.id);
            s2.bullets = s2.bullets.map((x) => (x.id === old.id ? { ...b } : x)).sort((x, y) => value(y.text) - value(x.text));
            consider(r, `swap in "${short(b.text, 48)}"`);
          }
        }
        if (sec.bullets.length > 1) for (const old of sec.bullets) {
          const r = structuredClone(cur);
          const s2 = sectionOf(r, m.kind, m.id);
          s2.bullets = s2.bullets.filter((x) => x.id !== old.id);
          consider(r, `drop "${short(old.text, 48)}"`);
        }
      }
      for (const s of master.summaries.filter((x) => x.approved && x.id !== cur.summary.id)) {
        const r = structuredClone(cur);
        r.summary = { id: s.id, text: s.text };
        consider(r, 'switch to the other approved summary');
      }
      const chosen = best as { r: TailoredResume; s: number; move: string } | null;
      if (!chosen) {
        gens.push({ n: g, best: curScore, tried, rejected, move: 'no move improves the score: converged' });
        log('think', `Gen ${g}: ${tried} mutants, none better. Converged.`);
        break;
      }
      cur = chosen.r;
      curScore = chosen.s;
      gens.push({ n: g, best: curScore, tried, rejected, move: chosen.move });
      log('ok', `Gen ${g}: ${tried} mutants (${rejected} over budget or refused) → ${curScore} by ${chosen.move}`);
    }
    const evolved: Candidate = { id: 'evolved', name: 'Evolved', idea: `${champ.name}, refined over ${gens.length - 1} generations`, resume: cur, screen: screen(cur, lex, budget), valid: validateResume(cur, master, rules).length === 0, wins: 0 };
    const baseline = cands[0]!;
    const lift = evolved.screen.total - baseline.screen.total;
    log(lift > 0 ? 'ok' : 'think', `A/B: evolved ${evolved.screen.total} vs production default ${baseline.screen.total} (${lift >= 0 ? '+' : ''}${lift}). Screeners are simulated, not real recruiters.`);
    return { value: { candidates: cands, champion: champ.id, generations: gens, evolved, baseline, lift, votes }, headline: `${champ.name} → evolved ${evolved.screen.total} (${lift >= 0 ? '+' : ''}${lift} vs default)` };
  });

  // 6. Proof: the validator re-checks the winner, and every line is traced to where it came from.
  const proof = rec.agent('proof', 'Validator', 'Proves every line is yours', (log) => {
    const final = swarm.evolved.valid ? swarm.evolved.resume : swarm.baseline.resume;
    const violations = validateResume(final, master, rules);
    const provenance: Mission['provenance'] = [{ where: 'Summary', text: final.summary.text, source: `your summary "${final.summary.id}", verbatim` }];
    for (const e of final.experience) {
      const m = master.experience.find((x) => x.id === e.id)!;
      for (const b of e.bullets) provenance.push({ where: `${e.title}, ${e.company}`, text: b.text, source: `line ${m.bullets.findIndex((x) => x.id === b.id) + 1} of this role, verbatim` });
    }
    for (const p of final.projects) for (const b of p.bullets) provenance.push({ where: p.name, text: b.text, source: 'your project line, verbatim' });
    log('tool', `validateResume(final, master) → ${violations.length} violation${violations.length === 1 ? '' : 's'}`);
    log(violations.length ? 'stop' : 'ok', violations.length ? `Refused: ${violations.map((v) => v.rule).join(', ')}` : `${provenance.length} lines traced to your resume, word for word. Titles, employers and dates unchanged.`);
    return { value: { final, violations, provenance }, headline: violations.length ? 'Refused' : `${provenance.length}/${provenance.length} lines verbatim`, status: violations.length ? 'stop' : 'ok' };
  });

  // 7. Writer: the cover letter, assembled only from the validated resume, then a tone check.
  const letter = rec.agent('writer', 'Cover letter', 'Writes from your lines only', (log) => {
    const l = writeCoverLetter(proof.final, { company: job.company, title: job.title });
    const tone = toneFindings(l.text).map(describeFinding);
    log('tool', `writeCoverLetter(validated resume) → ${l.text.split(/\s+/).length} words`);
    log('think', 'Greeting, one sentence naming the job, your summary and up to three of the chosen lines. Nothing new is written.');
    for (const t of tone) log('warn', `Tone: ${t}`);
    if (!tone.length) log('ok', 'Tone check: no machine-sounding wording.');
    return { value: { text: l.text, tone }, headline: tone.length ? `${tone.length} tone hint${tone.length > 1 ? 's' : ''}` : 'Ready, tone clean' };
  });

  // 8. Pilot: a dry run of a typical application form. Unknown answers go to the person; Submit is a wall.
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
      return asRow(f, answerField(f, { config: person.config, resumePath: 'tailored-resume.pdf', source: 'greenhouse', jobTitle: job.title, coverLetter: { text: letter.text, body: letter.text, path: null } }));
    });
    const filled = rows.filter((r) => r.outcome === 'filled').length;
    const ask = rows.filter((r) => r.outcome === 'asks-you');
    log('tool', `answerField × ${rows.length} questions (mock form, nothing sent)`);
    for (const r of rows) log(r.outcome === 'filled' ? 'ok' : r.outcome === 'asks-you' ? 'gap' : 'think', `${short(r.label, 60)} → ${r.outcome === 'filled' ? r.value : r.outcome === 'asks-you' ? 'left for you' : 'skipped'} (${r.why})`);
    log('stop', 'Submit: not pressed. A dry run stops here; a real one needs the person (or their signed approval).');
    return { value: rows, headline: `${filled} filled · ${ask.length} left for you · Submit blocked`, status: 'stop' };
  });

  return {
    job,
    person: { name: master.contact.name, fictional: person.fictional },
    agents: rec.runs,
    totalMs: now() - t0,
    fit: { score: skills.match.score, matched: skills.match.matched, missing: skills.match.missing, reasons: skills.report.reasons, gaps: skills.report.gaps },
    asked: skills.rows,
    checks,
    odds,
    swarm,
    final: proof.final,
    violations: proof.violations,
    provenance: proof.provenance,
    letter,
    form,
  };
}

export { list as joinList };
