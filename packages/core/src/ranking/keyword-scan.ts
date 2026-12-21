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

/**
 * Words a posting may use only once that are still worth matching: common tools, plus the business and
 * engineering terms ATS keyword tools also look for. Plain filler ("basic", "problem", "issues") is left out.
 */
const EXTRA = `react, angular, vue, node.js, next.js, python, go, golang, rust, c++, c#, .net, ruby, rails, php, swift, kotlin, scala,
graphql, rest, kafka, spark, airflow, dbt, snowflake, terraform, ansible, linux, gitlab, figma, tableau, excel, salesforce,
kubernetes, mongodb, elasticsearch, redis, bigquery, redshift, databricks, looker, power bi, javascript, typescript, js, html, css,
sql, nosql, postgresql, mysql, aws, gcp, azure, docker, jenkins, git, jira, confluence, api, microservices, etl,
ai, machine learning, ml, llm, data analysis, analysis, analytics, dataset, data, data pipelines, research,
programming, scripting, automation, optimization, performance, infrastructure, uptime, sla, kpi, okr, ops,
real time, standard operating procedure, sop, authorization, authentication,
security, fintech, finance, payments, risk, audit, compliance, regulatory, operations, logistics, supply chain,
computer science, mathematics, statistics, engineering, product management, project management, agile, scrum,
cross functional, stakeholders, customer success, social media, linkedin, instagram, tiktok, seo, marketing,
communication, leadership, mentoring, troubleshooting, root cause analysis, problem solving, fast paced, startup`
  .split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
const extraDefs: SkillDef[] = EXTRA.map((name) => ({
  name,
  pattern: new RegExp(`(?<![a-z0-9.])${name.split(' ').map(esc).join('[\\s-]+')}(?:e?s)?(?![a-z0-9+#])`, 'i'),
  kind: 'tool',
}));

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

