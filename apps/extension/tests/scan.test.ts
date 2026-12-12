import { describe, expect, it } from 'vitest';
import { jobKeywords, scan } from '../src/scan.ts';

const JOB = `Software Engineer. We build with TypeScript and React on AWS. You will own deployment pipelines and
documentation. Experience with Docker and Kubernetes. Strong documentation habits; you design APIs and own deployment.
Kubernetes in production. Equal opportunity employer.`;

describe('resume scan', () => {
  it('finds the posting keywords, known skills first, without filler words', () => {
    const k = jobKeywords(JOB);
    expect(k).toEqual(expect.arrayContaining(['typescript', 'react', 'aws', 'docker', 'kubernetes', 'deployment', 'documentation']));
    expect(k).not.toContain('experience');
    expect(k).not.toContain('employer');
  });

  it('matches only words the resume really has', () => {
    const r = scan('Built React apps in TypeScript, shipped Docker deployments, wrote documentation.', JOB);
    expect(r.matched).toEqual(expect.arrayContaining(['typescript', 'react', 'docker', 'deployment', 'documentation']));
    expect(r.missing).toEqual(expect.arrayContaining(['aws', 'kubernetes']));
    expect(r.score).toBe(Math.round((r.matched.length / (r.matched.length + r.missing.length)) * 100));
  });

  it('scores 0 for an empty posting', () => {
    expect(scan('anything', '').score).toBe(0);
  });
});
