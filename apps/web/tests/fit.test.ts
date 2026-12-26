import { describe, expect, it } from 'vitest';
import { fitReport, postingChecks } from '../src/fit.ts';
import type { MatchProfile } from '../src/match.ts';
import type { Job } from '../src/shared.ts';

const job = (over: Partial<Job>): Job => ({
  id: 'abc1234defg567',
  title: 'Data Analyst',
  company: 'Acme',
  location: 'Dallas, TX',
  moreLocations: 0,
  states: ['TX'],
  country: 'us',
  workplace: 'onsite',
  field: 'data',
  level: 'mid',
  pay: null,
  posted: '2026-12-09',
  skills: [],
  yearsMin: null,
  place: 'Dallas, TX',
  otherPlaces: [],
  ...over,
});

const profile = (over: Partial<MatchProfile> = {}): MatchProfile => ({
  v: 1,
  titles: ['Data Analyst'],
  skillItems: ['SQL', 'Excel'],
  skills: ['excel', 'sql'],
  years: 3,
  states: [],
  remoteOk: true,
  ...over,
});

describe('posting checks (no resume needed)', () => {
  it('quotes the posting for clearance, citizenship and no visa sponsorship', () => {
    const text = 'Requirements:\n- Active Secret clearance required.\n- Must be a U.S. citizen.\n- We are unable to sponsor visas for this role.';
    const checks = postingChecks(text);
    expect(checks.map((c) => c.kind)).toEqual(['clearance', 'citizenship', 'sponsorship']);
    expect(checks[0]!.evidence).toBe('- Active Secret clearance required.');
    expect(checks[2]!.title).toMatch(/sponsor/i);
  });

  it('a degree with an experience alternative, or a preferred clearance, is not flagged', () => {
    expect(postingChecks("Requirements:\n- Bachelor's degree in Biology or related field — OR — 3+ years of lab experience")).toEqual([]);
    expect(postingChecks("Requirements:\n- Bachelor's degree or equivalent experience\nNice to have:\n- Secret clearance")).toEqual([]);
  });

  it("a required degree is checked against the resume's education", () => {
    const text = "Requirements:\n- Bachelor's degree in Accounting required.";
    expect(postingChecks(text)[0]!.you).toBeUndefined();
    expect(postingChecks(text, { education: [], text: '' })[0]!.you).toMatch(/doesn.t list a degree/);
    expect(postingChecks(text, { education: ['B.S. Accounting, UT Austin'], text: '' })[0]!.you).toContain('B.S. Accounting, UT Austin');
  });

  it('a clearance is checked against what the resume says', () => {
    const text = 'Requirements:\n- Active TS/SCI clearance required.';
    expect(postingChecks(text, { education: [], text: 'Held an active Secret clearance' })[0]!.you).toMatch(/mentions a clearance/);
    expect(postingChecks(text, { education: [], text: 'Nothing here' })[0]!.you).toMatch(/doesn.t mention/);
  });

  it('a Public Trust is a background check after the offer, not a clearance to have', () => {
    const [c] = postingChecks('Clearance Required: Public Trust', { education: [], text: 'Nothing here' });
    expect(c).toMatchObject({ kind: 'clearance', title: 'Asks for a government background check (Public Trust)', you: expect.stringMatching(/after an offer/) });
    for (const text of ['Active Public Trust clearance required.', 'Clearance Required: Public Trust\nSecret clearance required after six months.', 'Active Secret clearance required.'])
      expect(postingChecks(text)[0]!.title).toBe('Asks for a security clearance');
  });

  it('"no experience required" is good news for a beginner, not a warning; long paragraphs are quoted by sentence', () => {
    expect(postingChecks('Requirements:\n- No experience needed, full training provided.')).toEqual([]);
    const [c] = postingChecks(`${'We are a growing team. '.repeat(20)}An active Secret clearance is required.`);
    expect(c!.kind).toBe('clearance');
    expect(c!.evidence.length).toBeLessThanOrEqual(240);
    expect(c!.evidence).toContain('Secret clearance');
  });

  it('nothing to check without a description', () => {
    expect(postingChecks('')).toEqual([]);
  });
});

describe('fit reasons and gaps', () => {
  it('names skills held and missing, split into required and nice-to-have', () => {
    const r = fitReport(job({}), 'Requirements:\n- SQL and Python\n- Excel\nNice to have:\n- Jira', profile());
    expect(r.reasons).toContain('Your resume names 2 of 4 skills it asks for: excel, sql');
    expect(r.gaps).toContain('Asks for skills your resume doesn’t name: python');
    expect(r.gaps).toContain('Nice-to-haves your resume doesn’t name: jira');
  });

  it('years asked versus held', () => {
    expect(fitReport(job({ yearsMin: 2 }), '', profile()).reasons).toContain('Asks for 2+ years; your resume shows about 3');
    expect(fitReport(job({ yearsMin: 6 }), '', profile()).gaps).toContain('Asks for 6+ years; your resume shows about 3');
  });

  it('title and field', () => {
    expect(fitReport(job({ title: 'Senior Data Analyst, Payments' }), '', profile()).reasons).toContain('Close to a role you’ve held or want: Data Analyst');
    const off = fitReport(job({ title: 'Registered Nurse', field: 'healthcare' }), '', profile());
    expect(off.gaps).toContain('A different line of work from the roles on your resume');
    const pharmacist = job({ title: 'Clinical Pharmacist', field: 'healthcare' });
    expect(fitReport(pharmacist, '', profile()).gaps).toContain('This work usually needs a license your resume doesn’t name');
    expect(fitReport(pharmacist, '', { ...profile(), study: ['healthcare'] }).gaps).not.toContain('This work usually needs a license your resume doesn’t name');
  });

  it('level against experience', () => {
    expect(fitReport(job({ level: 'lead' }), '', profile({ years: 2 })).gaps).toContain('Lead-level role; your resume shows about 2 years');
    expect(fitReport(job({ level: 'lead' }), '', profile({ years: 8 })).gaps.join()).not.toContain('Lead-level');
  });

  it('location against the states the person picked', () => {
    expect(fitReport(job({ workplace: 'remote', states: [] }), '', profile()).reasons).toContain('Remote');
    expect(fitReport(job({}), '', profile({ states: ['TX'] })).reasons).toContain('In a state you picked (TX)');
    expect(fitReport(job({}), '', profile({ states: ['CA'] })).gaps).toContain('Not in a state you picked (TX)');
    expect(fitReport(job({ country: 'intl', states: [] }), '', profile()).gaps).toContain('Outside the US');
  });

  it('without the full text it uses the skills the index lists', () => {
    const r = fitReport(job({ skills: ['sql', 'python'] }), null, profile());
    expect(r.reasons).toContain('Your resume names 1 of 2 skills in the job title: sql');
    expect(r.gaps).toContain('Asks for skills your resume doesn’t name: python');
  });

  it('says when the posting names too few skills to judge', () => {
    expect(fitReport(job({}), 'Join our team and do great work.', profile()).gaps).toContain('The posting doesn’t name specific skills, so skill fit can’t be judged');
  });

  it('a skill only implied by the resume counts but is not called "on your resume"', () => {
    const r = fitReport(job({}), 'Requirements:\n- SQL', profile({ skills: ['postgresql'], skillItems: ['PostgreSQL'] }));
    expect(r.reasons).toContain('Your resume names 1 of 1 skills it asks for: sql (from postgresql)');
  });
});
