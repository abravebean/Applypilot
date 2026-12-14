import { describe, expect, it } from 'vitest';
import { scan } from '../src/scan.ts';

const JOB = `Software Engineer. We build with TypeScript and React on AWS. You will own deployment pipelines and
documentation. Experience with Docker and Kubernetes. Strong documentation habits; you design APIs and own deployment.
Kubernetes in production. Equal opportunity employer.`;

describe('resume scan', () => {
  it('matches only words the resume really has, word for word', () => {
    const r = scan('Built React apps in TypeScript, shipped Docker deployments, wrote documentation.', JOB, 'Software Engineer');
    expect(r.matched).toEqual(expect.arrayContaining(['typescript', 'react', 'docker', 'documentation']));
    expect(r.missing).toEqual(expect.arrayContaining(['aws', 'kubernetes']));
    expect(r.matched).not.toContain('aws');
    expect(r.score).toBeGreaterThan(0);
    expect(r.score).toBeLessThan(100);
  });

  it('does not credit near-synonyms', () => {
    const r = scan('Wrote UI automation scripts.', 'We need strong test automation skills. Test automation is core. Test automation.', 'QA Engineer');
    expect(r.matched).not.toContain('test automation');
  });

  it('scores 0 for an empty posting', () => {
    expect(scan('anything', '').score).toBe(0);
  });
  it('a plural keyword matches the singular on the resume, but "news" is not "new"', () => {
    const r = scan('Owned the SLA and KPI dashboards; built payment APIs.', 'You will own SLAs for payments, KPIs and APIs. Read the news.', 'Engineer');
    expect(r.matched).toEqual(expect.arrayContaining(['slas', 'kpis', 'payments', 'apis']));
    expect(scan('Built a new tool.', 'We follow the news daily. News matters. Python.', 'Engineer').matched).not.toContain('news');
  });

  it("reads the role from a Greenhouse tab title, not the whole title", () => {
    const r = scan('Quality Assurance Analyst with Selenium.', 'Selenium and Selenium tests. '.repeat(10), 'Job Application for Quality Assurance Analyst at North America');
    expect(r.matched).toContain('quality assurance analyst');
    expect([...r.matched, ...r.missing].join(' ')).not.toMatch(/job application/);
  });

  it('finds single-mention terms ATS tools look for, and "js" is not read inside Node.js', () => {
    const r = scan('', 'We are a fintech. Own uptime and SLAs for real-time payments in BigQuery. Node.js helps.', 'Engineer');
    expect(r.missing).toEqual(expect.arrayContaining(['fintech', 'uptime', 'slas', 'real time', 'bigquery', 'node.js']));
    expect(r.missing).not.toContain('js');
  });
});
