import { extractTerms, recruiterScan, type LiteralTerm } from './recruiter-scan.ts';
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

/**
 * Terms ATS keyword tools look for that the skill dictionary has no entry for, or knows only inside a longer phrase.
 * Names that are also plain words (Go, React, Excel, Rust, Word) are left to the dictionary, which reads them only
 * as names: "go above and beyond" and "react quickly" are not keywords.
 */
const EXTRA = `angular, vue, node.js, next.js, golang, graphql, dbt, airflow, snowflake, looker, javascript, typescript, html, css, sql, nosql,
postgresql, mysql, gcp, docker, jira, confluence, api, microservices, llm, machine learning, data analysis, data pipelines,
programming, scripting, automation, analytics, uptime, sla, kpi, okr, standard operating procedure, sop, authentication,
security, fintech, finance, payments, risk, audit, compliance, regulatory, operations, logistics, supply chain,
computer science, mathematics, statistics, engineering, analysis, research, infrastructure, optimization,
product management, project management, agile, scrum,
customer success, social media, instagram, tiktok, seo, marketing, troubleshooting, root cause analysis`
  .split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
/** Short names read only as written in capitals: "REST", never "the rest". */
const EXTRA_AS_WRITTEN = ['AI', 'ML', 'REST', 'GPU', 'JS'];
const extraDef = (name: string, flags: string): SkillDef => ({
  name: name.toLowerCase(),
  pattern: new RegExp(`(?<![A-Za-z0-9.])${name.split(' ').map(esc).join('[\\s-]+')}(?:e?s)?(?![A-Za-z0-9+#])`, flags),
  kind: 'tool',
});
const extraDefs: SkillDef[] = [...EXTRA.map((name) => extraDef(name, 'i')), ...EXTRA_AS_WRITTEN.map((name) => extraDef(name, ''))];

/**
 * `company` is the employer: its name, its words and a product named after it are never offered as keywords. When
 * it isn't known, a Greenhouse tab title ("Job Application for QA Analyst at Acme") names it.
 */
export function scan(resume: string, job: string, title = '', company = ''): ScanResult {
  const employer = company.trim() || (title.match(/^\s*job application for\s+.+?\s+at\s+(.+?)\s*$/i)?.[1] ?? '');
  const r = recruiterScan(title, job, resume, resume, extraDefs, employer);
  const found = r.matched.length + r.missing.length > 0;
  return { score: found ? r.score : 0, matched: r.matched, missing: r.missing.map((m) => m.term) };
}


/** The keywords themselves, strongest first: what the rewrite tries to keep on the page. */
export function postingTerms(title: string, posting: string, company = ''): LiteralTerm[] {
  return extractTerms(title, posting, extraDefs, company);
}
