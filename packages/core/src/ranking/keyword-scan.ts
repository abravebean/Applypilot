import { recruiterScan } from './recruiter-scan.ts';
import type { SkillDef } from './skills.ts';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The keyword scan the Chrome extension shows as job analytics, shared so the site's Mission control lists the
 * same "Keyword matches" and "What's missing". Pure text matching on the person's own computer. No implied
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

