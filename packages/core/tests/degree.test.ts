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
  it('takes a degree for one way in where the line before or after names another', () => {
    for (const ways of [
      '- Technical Diploma/Certificate Practical Nursing Required or\n- Associates Degree Nursing Required',
      '- An AA, AS, AAS (or higher) degree, or\n- Two years of post-secondary coursework (60 semester credits)',
      '- 10 years of experience, or\n- Associate degree + 8 years, or\n- Bachelor’s degree + 6 years',
    ]) {
      expect(level(`Requirements:\n${ways}`), ways).toBeNull();
      expect(findBlockers(classifyLines(`Requirements:\n${ways}`), { requiresSponsorship: false }), ways).toEqual([]);
    }
    expect(level('Requirements:\n- Bachelor’s Degree in Occupational Therapy, or\n- Master’s Degree in Occupational Therapy')).toBe(2);
    expect(level('Requirements:\n- PhD in Chemistry with 5+ years of industry experience, or\n- Master’s Degree in Chemistry with 8+ years of experience')).toBe(3);
    expect(level('Requirements:\n- Bachelor’s Degree in Nursing from an accredited college or\n- IV certification and experience in central line care')).toBe(2);
  });
  it('knows a list of wishes by its heading', () => {
    for (const heading of ["What we'd also like you to have", 'An ideal candidate also has', 'Additional Preferences', 'Additional Skills/Preferences'])
      expect(level(`Requirements:\n- 2 years of SQL\n${heading}:\n- Bachelor's degree in business`), heading).toBeNull();
  });
  it('leaves unreadable postings null, never guessing', () => {
    expect(level("Requirements:\n- Develops degree plans for bachelor's degree students.\n- Reports to the Associate Dean of degree programs.")).toBeNull();
    expect(level('Requirements:\n- Degree required.')).toBeNull();
    expect(level("Requirements:\n- Bachelor's degree or equivalent experience.")).toBeNull();
    expect(level("Requirements:\n- Bachelor's degree in business and/or a minimum of 6 months work experience in a hospitality setting")).toBeNull();
    expect(level("Requirements:\n- Master's degree preferred.")).toBeNull();
    expect(level('Requirements:\n- 3 years of SQL')).toBeNull();
    expect(level('Requirements:\n- Master new tools quickly.')).toBeNull();
  });
  it.each([
    'In lieu of degree: Candidates with 9+ years of related work experience will be considered.',
    '5 years relevant experience may be substituted for the BA/BS degree requirement',
    'Four (4) years of additional experience may be substituted for a Bachelor’s degree.',
    'Relevant work experience may be considered in lieu of formal education',
    'An additional 4 years of relevant work experience may be considered in lieu of a completed degree',
    'While possessing the stated degree is preferred, Northwind also may consider applicants who hold some combination of coursework and experience, or who have extensive related professional experience.',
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

describe('a high school diploma, spelled in ways that hold the word "degree", is no degree', () => {
  const note = (line: string) => findBlockers(classifyLines(['Requirements:', `- ${line}`].join('\n')), { requiresSponsorship: false }).some((b) => b.kind === 'degree');
  it.each([
    'High school diploma or general education degree (GED)',
    'High school diploma or general education degree (GED) and 1 year experience in the drilling industry.',
    'Must have a high school degree',
    'No high school diploma, GED or college degree required',
    'High school diploma, GED or college degree',
    'Bachelor of Science degree or two additional years related professional experience',
    'Agricultural or green industry experience required, preferably have a degree in Horticulture',
    'Must have demonstrated 2+ years of experience working with people to help facilitate change or a Bachelor’s in the human services field.',
    'Graduated from an accredited associate degree program or have at least 2 years of relevant experience.',
    'Degree in Kinesiology, Exercise Fitness, or related field, or National Personal Training Certification',
  ])('no note: %s', (line) => expect(note(line)).toBe(false));
  it.each([
    "High school diploma and a bachelor's degree in Education",
    'A college degree in Horticulture is required',
    'No exceptions: a college degree is required',
    '5 years of experience with a bachelor’s or master’s degree',
    'Applicants without a college degree will not be considered',
    'Degree in Accounting or Finance with CPA certification',
    'Experience in sales and a bachelor’s degree',
    'Bachelor’s or master’s degree in engineering (MBA is an asset)',
    'Bachelor’s degree required, an advanced degree is an asset',
    'Bachelor’s degree in finance or real estate; asset management experience is helpful',
  ])('a note: %s', (line) => expect(note(line)).toBe(true));
});

describe('a degree that is named but not asked for', () => {
  const note = (line: string) => findBlockers(classifyLines(['Requirements:', `- ${line}`].join('\n')), { requiresSponsorship: false }).some((b) => b.kind === 'degree');
  it.each([
    'Learn from early education experts while having the opportunity to pursue a CDA or college degree at no cost.',
    'Provide 360-degree personalized solutions for the unique needs of pets and pet parents.',
    'This factor is important if it occurs to a considerable degree and requires the substantial use of back muscles.',
    'Completion of certain milestones such as obtaining an advanced degree do not guarantee a promotion.',
    'Programs range from high school completion to bachelor’s degrees, including English language learning.',
    'We hire people, not resumes, and we don’t require a degree.',
    'Roles at this level typically do not require a university / college degree.',
    'Applicants who possess a master’s degree will be entitled to a salary incentive of an additional 5%.',
    'Share a caseload with an experienced BA in the center who serves as a mentor and coach',
    'While a degree in education is highly valued, applicants with relevant experience may be considered.',
    'Obtain a BSN degree within five (5) years of job entry date.',
    'A post-secondary degree or diploma is an asset',
    'A relevant degree in market research, business, economics or a related discipline is beneficial.',
    'A bachelor’s degree or diploma in marketing, event management, or a related field is an asset',
    'Technical degree (not required) or technical background',
    'College degree/advanced degree: not required',
  ])('%s', (line) => expect(note(line)).toBe(false));
  it('is the classroom aide’s one way in of three', () => {
    const aide = ['Requirements:', '- Associate degree or higher; or', '- 48 college credits; or', '- a passing score on the ParaPro assessment'].join('\n');
    expect(findBlockers(classifyLines(aide), { requiresSponsorship: false }).some((b) => b.kind === 'degree')).toBe(false);
  });
});

describe('a list that goes on "or 9 years of experience" in a sentence or a line of its own', () => {
  const asks = (t: string) => findBlockers(classifyLines(t), { requiresSponsorship: false }).some((b) => b.kind === 'degree');
  it.each([
    "Requirements:\n- Bachelor's Degree and a minimum of 12 years of prior related experience; or, in lieu of a degree, a minimum of 16 years of prior related experience.",
    "Requirements:\n- Bachelor's degree and a minimum of 4 years of prior relevant experience; or, graduate degree and a minimum of 2 years of prior related experience; or, in lieu of a degree, minimum of 10 years of prior related experience",
    "Requirements:\n- Typically requires a minimum of 5 years of related experience with a Bachelor's degree; or 3 years and a Master's degree; or a PhD without experience; or equivalent work experience.",
    "Requirements:\n- Bachelor's degree in Computer Science or a related field;\n- or a high school diploma/GED with four additional years of relevant experience.",
    "Requirements:\n- Bachelor's degree in Construction, Civil Engineering or Construction Management, or\n- Equivalent experience",
    "Requirements:\n- Bachelor's degree in project management or business administration,\n- or a minimum of six (6) years of relevant experience.",
    "Requirements:\n- Bachelor's degree in a related field with three (3) or more years of relevant experience.\n- Alternatively, seven (7) or more years of relevant professional experience.",
    "Minimum Education:\n- Bachelor's degree in Logistics or Engineering. An equivalency of four (4) additional years' experience in the areas below with a high school diploma/GED.",
    "Requirements:\n- Bachelor's degree in accounting. 4 additional years of relevant experience may substitute.",
    "Requirements:\n- Master's degree with 12 years of experience.\nThe Government may, at its sole discretion, accept relevant experience performing substantially similar duties in lieu of the minimum educational degree requirement.",
  ])('experience will do: %s', (t) => {
    expect(asks(t)).toBe(false);
    expect(level(t)).toBeNull();
    expect(takesExperience(classifyLines(t))).toBe(true);
  });
  it.each([
    "Requirements:\n- Typically requires 7 years of related experience with a Bachelor's degree; or 5 years with a Master's degree; or 3 years with a PhD.",
    "Requirements:\n- Master's degree in Clinical Psychology.\n- or at least 5 years post license experience in psychology.",
    "Requirements:\n- Bachelor's degree in nursing.\n- Valid license or permit.\n- 5 years of experience.",
    "Requirements:\n- Bachelor's degree in Biology.\n- Forklift certificate\n- or 2 years of warehouse experience.",
    "Requirements:\n- BS/MS degree in Computer Science or…\n- 10+ years of professional experience.",
    "Requirements:\n- Juris Doctor degree from an accredited school.\n- Bachelor's degree from a four-year university; or 5 years of equivalent experience in legal practice.",
    "Requirements:\n- Bachelor's degree in Finance required.\n- MBA\n- or 10 years of banking experience.",
  ])('a degree all the same: %s', (t) => {
    expect(asks(t)).toBe(true);
  });
});
