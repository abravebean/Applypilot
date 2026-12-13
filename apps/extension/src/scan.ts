import { recruiterScan } from '@applypilot/core/ranking/recruiter-scan.ts';
import type { SkillDef } from '@applypilot/core/ranking/skills.ts';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The popup's resume scan: the posting's own keywords (the same recruiter-style scan the ApplyPilot bot uses),
 * checked word for word against the person's resume. Pure text matching on the person's own computer. No implied
 * skills: "missing" is an honest list of words to consider adding if true, never a claim about the person.
 */
export interface ScanResult {
  score: number; // 0-100
  matched: string[];
  missing: string[];
}

/** Common tools a posting may name only once; the core dictionary is QA-focused. */
const EXTRA = `react angular vue node.js next.js python go golang rust c++ c# .net ruby rails php swift kotlin scala
graphql rest kafka spark airflow dbt snowflake terraform ansible linux gitlab figma tableau excel salesforce
kubernetes mongodb elasticsearch redis`.split(/\s+/);
const extraDefs: SkillDef[] = EXTRA.map((name) => ({ name, pattern: new RegExp(`(?<![a-z0-9])${esc(name)}(?![a-z0-9+#])`, 'i'), kind: 'tool' }));

export function scan(resume: string, job: string, title = ''): ScanResult {
  const r = recruiterScan(title, job, resume, resume, extraDefs);
  const found = r.matched.length + r.missing.length > 0;
  return { score: found ? r.score : 0, matched: r.matched, missing: r.missing.map((m) => m.term) };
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
