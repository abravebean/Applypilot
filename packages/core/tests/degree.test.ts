import { describe, expect, it } from 'vitest';
import { findBlockers, requiredDegree, takesExperience } from '../src/ranking/blockers.ts';
import { classifyLines } from '../src/ranking/sections.ts';

const level = (t: string) => requiredDegree(classifyLines(t));

describe('requiredDegree', () => {
  it('reads the level a posting requires', () => {
    expect(level('Requirements:\n- Associate degree in nursing required.')).toBe(1);
    expect(level("Requirements:\n- Bachelor's degree in Education required.")).toBe(2);
    expect(level("Requirements:\n- Master's degree in Statistics.")).toBe(3);
    expect(level('Requirements:\n- PhD in Chemistry.')).toBe(4);
    expect(level('Requirements:\n- Knows where founders are: labs, PhD programs, hackathons.')).toBe(null);
  });
  it('takes the lowest level when several are named', () => {
    expect(level("Requirements:\n- Bachelor's or Master's degree in a related field.")).toBe(2);
  });
  it("doesn't call a master's a must where a bachelor's, or a bachelor's and years of work, will do", () => {
    expect(level("Requirements:\n- Bachelor's degree in Statistics, or equivalent experience.\n- Master's degree in Statistics.")).toBeNull();
    expect(level("Requirements:\n- Master's degree in Economics.\n- Bachelor's degree and 3 years of modeling will be accepted in lieu of a master's.")).toBeNull();
    expect(level('Led by Dana Smith, MD, PhD, the lab studies sleep.\nRequirements:\n- Two years of lab work.')).toBeNull();
    expect(level("Requirements:\n- Master's degree in social work.\nThe University offers bachelor's degrees in more than 200 areas.")).toBe(3);
  });
  it('leaves unreadable postings null, never guessing', () => {
    expect(level('Requirements:\n- Degree required.')).toBeNull();
    expect(level("Requirements:\n- Bachelor's degree or equivalent experience.")).toBeNull();
    expect(level("Requirements:\n- Master's degree preferred.")).toBeNull();
    expect(level('Requirements:\n- 3 years of SQL')).toBeNull();
    expect(level('Requirements:\n- Master new tools quickly.')).toBeNull();
  });
  it.each([
    'In lieu of degree: Candidates with 9+ years of related work experience will be considered.',
    '5 years relevant experience may be substituted for the BA/BS degree requirement',
    'Four (4) years of additional experience may be substituted for a Bachelor’s degree.',
    'Relevant work experience may be considered in lieu of formal education',
    '3+ years in test engineering; in lieu of a degree, 7+ years of hands-on experience required',
    'Employer will accept any suitable combination of education, training, or experience.',
    'OR a combination of education and experience',
    'We may consider an equivalent combination of knowledge, skills, education, and experience to meet minimum qualifications.',
    'Other combinations of education and/or experience may be considered.',
    'Equivalent work experience may be considered.',
    'Five (5) years of direct work experience may be considered as a substitute for a degree.',
    'Extensive technical background in lieu of a college degree is considered.',
    'Degree Equivalency Clause: Four years of direct experience for a bachelor’s degree.',
    'May substitute two (2) years experience for the degree.',
    'Bachelor’s degree in Engineering or equivalent work experience.',
    'Bachelor’s Degree and minimum 4 years of prior experience. Graduate Degree and a minimum of 2 years. In lieu of a degree, minimum of 8 years of prior experience.',
  ])('asks for no degree when another line says experience will do: %s', (line) => {
    const text = `Requirements:\n- Bachelor's degree in Engineering.\n- Writes clear reports.\n- ${line}`;
    expect(level(text)).toBeNull();
    expect(findBlockers(classifyLines(text), { requiresSponsorship: false }).map((b) => b.kind)).not.toContain('degree');
  });
  it.each([
    'Pay depends on location and on an equivalent combination of education and experience.',
    '6 years of experience may be substituted for a Master’s degree.',
    'Experience may not be substituted for a degree.',
    'A Master’s degree may be substituted for two years of experience.',
    'Your pay is based on your particular combination of education, skills and experience.',
    'A mix of teaching education or work experience is welcome.',
    'Bachelor’s degree and 4 years of experience in energy trading or relevant experience.',
    'Bachelor’s degree in a STEM field and 12 years of relevant military/professional experience.',
    'Experience shown by professional work, student projects, or a combination of both.',
  ])('still asks for one: %s', (line) => {
    expect(level(`Requirements:\n- Bachelor's degree in Engineering.\n- Writes clear reports.\n- ${line}`)).toBe(2);
  });
});

describe('takesExperience: a degree is named, and work experience will do instead', () => {
  const takes = (...asked: string[]) => takesExperience(classifyLines(['Requirements:', ...asked.map((x) => `- ${x}`)].join('\n')));
  it.each([
    "Bachelor's degree in Finance or a related field, or equivalent work experience.",
    'BS in Computer Science (or equivalent practical experience)',
    "Bachelor's degree in computer science or computer engineering; or equivalent experience",
    "Bachelor's degree in Chemistry, or an equivalent mix of education and work experience.",
    'Technical degree or related work experience',
    "Bachelor's degree, or 9 years of equivalent experience",
    "Bachelor's degree plus 9 years of experience, or 13 years of experience in lieu of a degree.",
  ])('yes: %s', (line) => expect(takes(line)).toBe(true));
  it('yes, when another line says so', () => {
    expect(takes("Bachelor's degree in Nursing.", 'Keeps records.', 'Relevant work experience may be considered in lieu of formal education')).toBe(true);
  });
  it.each([
    "Bachelor's degree in Finance.",
    "Bachelor's degree or equivalent",
    "Bachelor's degree or foreign equivalent degree and two years of experience",
    "Bachelor's degree in Finance or a related field and 5 years of work experience",
    "Bachelor's degree with 2 or 3 years of related experience",
    "Bachelor's degree in Finance or related experience preferred",
    '5 years of sales or related experience',
    'No degree required. Forklift or related experience helps.',
  ])('no: %s', (line) => expect(takes(line)).toBe(false));
  it('no, when a lower degree is a must all the same', () => {
    expect(takes("Bachelor's degree required.", "Master's degree or equivalent experience")).toBe(false);
  });
});
