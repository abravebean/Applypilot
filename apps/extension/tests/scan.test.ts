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
});
