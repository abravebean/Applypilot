/**
 * One row per job for each batch: what was filled, where each answer came from, the evidence and the result.
 * Meant to be read by a person checking someone's run in a few minutes, so it is plain JSON lines plus a CSV.
 */

export interface FieldLog {
  label: string;
  required: boolean;
  /** Which rule answered it (questions.ts key). */
  key?: string;
  kind: string;
  value: string;
  /** Where the answer came from, in words. */
  why: string;
}

export interface RunLogRow {
  at: string;
  batchId: string;
  applicationId: string;
  person: string;
  jobId: string;
  company: string;
  title: string;
  url: string;
  mode: 'dry' | 'real';
  outcome: string;
  reason: string | null;
  fields: FieldLog[];
  unanswered: Array<{ label: string; reason: string }>;
  evidence: { screenshot: string | null; valuesFile: string | null; valuesHash: string | null };
  /** Wording problems found in generated text (see tailoring/tone.ts). */
  tone: string[];
}

const SOURCES: Record<string, string> = {
  first_name: 'profile: legal first name',
  last_name: 'profile: legal last name',
  preferred_name: 'profile: preferred name',
  full_name: 'profile: legal name',
  email: 'profile: email',
  phone: 'profile: phone',
  linkedin: 'profile: LinkedIn URL',
  github: 'profile: GitHub URL',
  website: 'profile: portfolio URL',
  position_applied: "the posting's title",
  country: 'profile: country',
  work_country: 'profile: country',
  location: 'profile: city and state',
  plan_remote: 'answers: preferred work arrangement',
  onsite: 'answers: accepted work arrangements',
  current_company: 'resume: current role',
  current_title: 'resume: current role',
  sponsorship: 'answers: needs sponsorship',
  work_authorization: 'answers: authorized to work in the US',
  relocate: 'answers: willing to relocate',
  over_18: 'answers: over 18',
  background_check: 'answers: background check OK',
  drug_screen: 'answers: drug screen OK',
  non_compete: 'answers: non-compete',
  previously_employed: 'answers: worked here before',
  previously_applied: 'answers: applied here before',
  salary: 'answers: expected salary',
  start_date: 'answers: start date',
  notice_period: 'answers: notice period',
  years_experience: 'answers: years of experience',
  how_did_you_hear: 'answers: how you heard (by source)',
  school: 'answers: education (from resume)',
  degree: 'answers: education (from resume)',
  has_diploma: 'answers: education (from resume)',
  discipline: 'answers: education (from resume)',
  consent: 'answers: consent to data processing',
  marketing_opt_in: 'rule: always opt out of marketing',
  resume: 'tailored resume for this job',
  cover_letter: 'cover letter built from resume lines only',
  why_interested: 'cover letter body (resume lines only)',
};

export function whyFor(key: string | undefined): string {
  if (!key) return 'no rule';
  if (key.startsWith('eeo_') || key === 'pronouns') return 'rule: always decline self-identification';
  return SOURCES[key] ?? `rule: ${key}`;
}

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Quote everything; neutralize spreadsheet formulas in text that came from a web page.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const HEADER = ['at', 'person', 'company', 'title', 'outcome', 'reason', 'filled', 'unanswered', 'tone', 'screenshot', 'values file', 'values hash', 'application id', 'url'];

/** CSV for a spreadsheet: one row per job; fields as "Label = value (why)" lines in one cell. */
export function runLogCsv(rows: RunLogRow[]): string {
  const lines = rows.map((r) =>
    [
      r.at,
      r.person,
      r.company,
      r.title,
      r.outcome,
      r.reason,
      r.fields.map((f) => `${f.label} = ${f.value} (${f.why})`).join('\n'),
      r.unanswered.map((u) => `${u.label}: ${u.reason}`).join('\n'),
      r.tone.join('\n'),
      r.evidence.screenshot,
      r.evidence.valuesFile,
      r.evidence.valuesHash,
      r.applicationId,
      r.url,
    ]
      .map(cell)
      .join(','),
  );
  return [HEADER.map(cell).join(','), ...lines].join('\r\n') + '\r\n';
}

/** A few lines per job, for reading in a terminal or a chat. */
export function runLogSummary(rows: RunLogRow[]): string {
  const count = (o: string) => rows.filter((r) => r.outcome === o).length;
  const head = `${rows.length} jobs: ${count('ready')} ready for approval, ${count('needs_review')} need answers, ${count('submitted') + count('unconfirmed')} sent, ${rows.length - count('ready') - count('needs_review') - count('submitted') - count('unconfirmed')} other.`;
  const body = rows.map((r) => {
    const out = [`- ${r.company} · ${r.title}: ${r.outcome}${r.reason ? ` (${r.reason})` : ''}`];
    for (const u of r.unanswered) out.push(`    ? ${u.label}: ${u.reason}`);
    for (const t of r.tone) out.push(`    ~ ${t}`);
    if (r.evidence.screenshot) out.push(`    screenshot: ${r.evidence.screenshot}`);
    return out.join('\n');
  });
  return [head, ...body].join('\n');
}
