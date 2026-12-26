/**
 * Why a job fits, where it falls short, and requirements that can rule a person out, for the job page.
 * Runs only in the visitor's browser, from the posting they opened and the resume kept in that browser.
 * Built on core's ranking rules: the same section-aware skill weights and the same blocker patterns the
 * extension uses, with every blocker quoting the posting's own words.
 */
import { findBlockers, type BlockerKind } from '@applypilot/core/ranking/blockers.ts';
import { askedSkills } from '@applypilot/core/ranking/score.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { currentSkillNames, resumeSkillDefs, SKILL_KIND, withImplied } from '@applypilot/core/ranking/skills.ts';
import { fieldsOf, homeState, lacksLicense, jobFit, shutOut, studiesFor, titlesWanted, type MatchProfile } from './match.ts';
import { closedStates, inWords, type Job } from './shared.ts';

export interface PostingCheck {
  kind: BlockerKind;
  /** What the posting asks, in plain words. */
  title: string;
  /** The posting's own line (or sentence), verbatim. */
  evidence: string;
  /** How it compares with the resume, when there is one and it can say. */
  you?: string;
}

/** What the stored resume says that matters to these checks. */
export interface ResumeFacts {
  education: string[];
  /** All of the resume's text, to look for a clearance. */
  text: string;
}

/** "No experience required" is no warning: a nurse's, a cashier's and a caregiver's posting say it. Signs of a scam have their own check (`scam-signs.ts`). */
type CheckKind = Exclude<BlockerKind, 'suspicious'>;

const TITLES: Record<CheckKind, string> = {
  clearance: 'Asks for a security clearance',
  citizenship: 'Asks for US citizenship',
  sponsorship: 'Says it won’t sponsor a work visa',
  degree: 'Asks for a degree, with no experience alternative',
};
const ORDER: CheckKind[] = ['clearance', 'citizenship', 'sponsorship', 'degree'];
const DEGREE_LINE = /\b(bachelor|master|associate|doctor|ph\.?\s?d|mba|bsn|msn|b\.?\s?sc?|m\.?\s?sc?|b\.?\s?a|m\.?\s?a|degree|diploma)\b/i;
const CLEARANCE_TEXT = /\b(clearance|ts\/sci|top secret|public trust)\b/i;
/** Public Trust is a background check, usually begun after the offer. Only when nothing says it must be held already, and no secret level is named anywhere. */
const PUBLIC_TRUST = /^(?!.*\b(?:active|current|currently|existing|already|in place|interim|transfer\w*|day one|to (?:start|begin)|prior to)\b).*\bpublic trust\b/is;
const SECRET_LEVEL = /\b(?:secret|ts\/sci|sci|polygraph)\b/i;
const MAX_QUOTE = 240;

function shorten(s: string): string {
  const t = s.trim();
  return t.length <= MAX_QUOTE ? t : `${t.slice(0, MAX_QUOTE - 1).trimEnd()}…`;
}

function compare(kind: CheckKind, r: ResumeFacts | undefined): string | undefined {
  if (kind === 'sponsorship') return 'This matters only if you’ll need visa sponsorship to work in the US.';
  if (!r) return undefined;
  if (kind === 'degree') {
    const line = r.education.find((e) => DEGREE_LINE.test(e)) ?? r.education[0];
    return line ? `Your resume lists: ${line}. Check it’s the kind they ask for.` : 'Your resume doesn’t list a degree.';
  }
  if (kind === 'clearance') return CLEARANCE_TEXT.test(r.text) ? 'Your resume mentions a clearance. Check it’s the level they ask for.' : 'Your resume doesn’t mention one.';
  return undefined;
}

/**
 * Requirements in the posting that can rule someone out. Sponsorship is always checked, since the site
 * doesn't ask whether a visitor needs a visa. Errs toward showing: a line to read costs little.
 */
export function postingChecks(description: string, resume?: ResumeFacts): PostingCheck[] {
  if (!description.trim()) return [];
  const found = findBlockers(classifyLines(description), { requiresSponsorship: true });
  return found
    .filter((b): b is typeof b & { kind: CheckKind } => b.kind !== 'suspicious')
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    .map((b) => {
      const trust = b.kind === 'clearance' && PUBLIC_TRUST.test(b.evidence) && !SECRET_LEVEL.test(description);
      const you = trust ? 'You usually don’t need it to apply: the check starts after an offer.' : compare(b.kind, resume);
      return { kind: b.kind, title: trust ? 'Asks for a government background check (Public Trust)' : TITLES[b.kind], evidence: shorten(b.evidence), ...(you ? { you } : {}) };
    });
}

export interface FitReport {
  reasons: string[];
  gaps: string[];
}

const REQUIRED = 0.75; // core weight for responsibilities; requirements are 1, nice-to-haves 0.4
const MIN_EVIDENCE = 3;
const list = (xs: string[]) => xs.slice(0, 5).join(', ');

/**
 * Plain reasons and gaps, each a fact the page can back up: skills asked versus named on the resume,
 * years asked versus held, title, level and location. `description` null means the posting's text isn't
 * available, so the skills the index lists stand in (all treated as required).
 */
export function fitReport(job: Job, description: string | null, p: MatchProfile): FitReport {
  const reasons: string[] = [];
  const gaps: string[] = [];

  // ---- skills
  const asked = description === null ? new Map(job.skills.map((s) => [s, 1])) : askedSkills(job.title, description, resumeSkillDefs(p.skillItems), job.company);
  const named = currentSkillNames(p.skills);
  /** A skill the resume implies (PostgreSQL → SQL) is credited, and labelled with what the resume really says. */
  const source = (skill: string) => (named.has(skill) ? skill : [...named].find((s) => withImplied(new Set([s])).has(skill)));
  const held: string[] = [];
  const missReq: string[] = [];
  const missNice: string[] = [];
  let weight = 0;
  const sorted = [...asked].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [skill, ctx] of sorted) {
    weight += ctx;
    const from = source(skill);
    if (from) held.push(from === skill ? skill : `${skill} (from ${from})`);
    else (ctx >= REQUIRED ? missReq : missNice).push(skill);
  }
  const noText = description === null;
  if (held.length) reasons.push(noText ? `Your resume names ${held.length} of ${asked.size} skills in the job title: ${list(held)}` : `Your resume names ${held.length} of ${asked.size} skills it asks for: ${list(held)}`);
  // A license or certification is checked before anything else, so it leads and is never lost in a long list.
  const isCredential = (skill: string) => SKILL_KIND.get(skill) === 'credential';
  const missCredential = missReq.filter(isCredential);
  const missOther = missReq.filter((s) => !isCredential(s));
  if (missCredential.length) gaps.push(`Asks for a license or certification your resume doesn’t name: ${list(missCredential)}`);
  else if (lacksLicense(job, p)) gaps.push('This work usually needs a license your resume doesn’t name');
  if (missOther.length) gaps.push(`Asks for skills your resume doesn’t name: ${list(missOther)}`);
  if (missNice.length) gaps.push(`Nice-to-haves your resume doesn’t name: ${list(missNice)}`);
  if (noText) gaps.push('We haven’t read the posting, so only the job title was checked; open it for the real requirements');
  else if (asked.size === 0) gaps.push('The posting doesn’t name specific skills, so skill fit can’t be judged');
  else if (weight < MIN_EVIDENCE) gaps.push('The posting names only a few skills, so skill fit is a rough guess');

  // ---- title and field
  const myFields = fieldsOf(p);
  const studying = studiesFor(job, p, myFields);
  const closest = titlesWanted(p).find((t) => jobFit(job, p, new Set(), [t]) >= 0.6);
  if (closest) reasons.push(`Close to a role you’ve held or want: ${closest}`);
  else if (jobFit(job, p, myFields) >= 0.3 && myFields.has(job.field) && job.field !== 'other') reasons.push('Same field as roles on your resume');
  else if (studying) reasons.push('In the field you study');
  else if (jobFit(job, p, myFields) < 0.3) gaps.push('A different line of work from the roles on your resume');

  // ---- years and level
  if (job.yearsMin !== null) {
    const line = job.yearsMin === 0 ? 'Open to people with no experience' : `Asks for ${job.yearsMin}+ years; your resume shows about ${p.years}`;
    (job.yearsMin <= p.years ? reasons : gaps).push(line);
  }
  if (job.level === 'lead' && p.years < 5) gaps.push(`Lead-level role; your resume shows about ${p.years} years`);
  else if (job.level === 'senior' && p.years < 3) gaps.push(`Senior-level role; your resume shows about ${p.years} years`);
  else if (job.level === 'intern' && p.years >= 2 && !studying) gaps.push('An internship; your resume shows more experience than most interns have');

  // ---- location
  if (job.country === 'intl') gaps.push('Outside the US');
  else if (shutOut(job, p)) gaps.push(closedStates(job.states).length ? `Remote, but they don’t hire in ${inWords(closedStates(job.states))}` : `Remote, but only for people living in ${job.states.length > 5 ? `${job.states.length} states, and not yours` : inWords(job.states)}`);
  else if (job.workplace === 'remote') (p.remoteOk ? reasons : gaps).push(p.remoteOk ? 'Remote' : 'Remote, and you turned remote jobs off');
  else if (p.states.length) {
    const hit = job.states.filter((s) => p.states.includes(s));
    if (hit.length) reasons.push(`In a state you picked (${hit.join(', ')})`);
    else gaps.push(`Not in a state you picked (${job.states.join(', ') || 'location not listed'})`);
  } else if (homeState(p)) {
    if (job.states.includes(homeState(p))) reasons.push(`In ${homeState(p)}, where you want to work`);
    else gaps.push(`${job.states.length ? `In ${job.states.join(', ')}` : 'Location not listed'}; you want to work near ${p.near}`);
  }

  return { reasons, gaps };
}

/** A gap that says how sure the match is or where the job is: worth knowing, but nothing a person could add to a resume. */
export const isNote = (gap: string) =>
  /^(?:We haven’t read the posting|The posting (?:doesn’t name specific|names only a few) skills|A different line of work|An internship;|Outside the US|Remote, but only for people living in|Not in a state you picked)|; you want to work near /.test(gap);
/** A gap that only lists skills, which stand one by one among the missing keywords already. */
export const isSkillList = (gap: string) => /^(?:Asks for skills|Nice-to-haves) your resume doesn’t name: /.test(gap);
