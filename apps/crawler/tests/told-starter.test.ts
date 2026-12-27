import { describe, expect, it } from 'vitest';
import { parseGreenhouse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { parseBambooDetail, parseJobPage, parsePersonio, parseRecruitee } from '../src/sources/index.ts';

describe('"entry level", as the board itself says it', () => {
  it('is read from BambooHR', () => {
    const job = (minimumExperience: string | null) => parseBambooDetail({ result: { jobOpening: { description: '<p>Pack orders.</p>', minimumExperience } } })!.starter;
    expect(['Entry-level', 'Mid-level', 'Experienced', null].map(job)).toEqual([true, undefined, undefined, undefined]);
  });
  it('is read from JazzHR', () => {
    const job = (experienceRequirements: unknown) =>
      parseJobPage(`<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', description: 'Pack orders.', experienceRequirements })}</script>`).starter;
    expect(['Entry Level', 'Mid Level', 'Entry level or 5 years', { '@type': 'OccupationalExperienceRequirements' }, undefined].map(job)).toEqual([true, undefined, undefined, undefined, undefined]);
  });
  it('is read from Recruitee and Personio', () => {
    const recruitee = (experience_code: string) => parseRecruitee({ offers: [{ id: 1, title: 'Packer', slug: 'packer', experience_code }] } as never, 'acme').postings[0]!.starter;
    expect(['entry_level', 'mid_level'].map(recruitee)).toEqual([true, undefined]);
    const personio = (seniority: string) => parsePersonio(`<workzag-jobs><position><id>1</id><name>Packer</name><seniority>${seniority}</seniority></position></workzag-jobs>`, 'acme.jobs.personio.de').postings[0]!.starter;
    expect(['entry-level', 'experienced'].map(personio)).toEqual([true, undefined]);
  });
  it('is read from the field an employer adds to its Greenhouse board', () => {
    const job = (name: string, value: unknown) =>
      parseGreenhouse({ jobs: [{ id: 1, title: 'Packer', absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/1', metadata: [{ name, value }] }] } as never, { name: 'Acme', ats: 'greenhouse', board: 'acme' } as never)[0]!.starter;
    expect([job('Experience Level', 'Entry-level'), job('Career Level', ['Entry']), job('Experience Level', 'Mid-level'), job('Program', 'Entry-level'), job('Experience Level', ['Entry-level', 'Senior'])]).toEqual([true, true, undefined, undefined, undefined]);
  });
});
