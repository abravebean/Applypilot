import { describe, expect, it } from 'vitest';
import { requiredDegree, visaSponsorship } from '../src/ranking/blockers.ts';
import { classifyLines } from '../src/ranking/sections.ts';
import { isTemporary, typeFromTitle } from '../src/discovery/job-type.ts';
import { countsStudentYears, experienceIsAPlus, extractYearsRequired, needsNoExperience, saysEntryLevel } from '../src/discovery/normalize.ts';

describe('what a posting says about visas', () => {
  it.each([
    ['Visa Sponsorship Available: No', 'no'],
    ['Sponsorship: Not available', 'no'],
    ['This role is not eligible for visa support.', 'no'],
    ['This position is not eligible for U.S. work authorization sponsorship.', 'no'],
    ['Must be able to work in the United States without the need for current or future employment-based visa sponsorship.', 'no'],
    ['We are prohibited from offering sponsorship for this role.', 'no'],
    ['Employment-based non-immigrant visa sponsorship, including H-1B and TN, is not offered for this role.', 'no'],
    ['Applicants must be authorized to work without requiring present or future employer-provided visa sponsorship.', 'no'],
    ['We are not currently hiring individuals for this position who now or in the future will require sponsorship.', 'no'],
    ['You must be able to work in the US without requiring employer-sponsored visa support.', 'no'],
    ['We are unable to sponsor visas at this time.', 'no'],
    ['Sponsorship is unavailable for this position.', 'no'],
    ['We do sponsor visas! If we make you an offer, we will make every reasonable effort to get you a visa.', 'yes'],
    ['The company sponsors qualified candidates for H-1B and O-1 visas.', 'yes'],
    ['We offer H-1B visa sponsorship for this role.', 'yes'],
    ['This position is eligible for TN sponsorship.', 'yes'],
    ['Candidates requiring visa sponsorship are welcome to apply.', 'yes'],
    ['Visa sponsorship where applicable.', 'yes'],
    ['Benefits: Visa sponsorship and relocation assistance provided.', 'yes'],
    ['Visa sponsorship is available for this position.', 'yes'],
    ['Visa Sponsorship Available: Yes', 'yes'],
    // Not said either way.
    ['Visa sponsorship may be considered on a case-by-case basis.', null],
    ['Will you now or in the future require sponsorship for an employment visa?', null],
    ['Manage our sponsor bank partnerships and the sponsorship revenue of our events.', null],
    ['Benefits include, but are not limited to, employer-sponsored health insurance.', null],
    ['Please indicate whether or not you need sponsorship.', null],
    ['Work with the clinical trial sponsor to review protocols.', null],
    // A list with no full stops: a "may" elsewhere says nothing about this line.
    ['Perks - Free lunch at the office - Visa sponsorship available - You may work from home on Fridays - This is not a remote role', 'yes'],
    ['Visa sponsorship: We sponsor visas on a case-by-case basis.', null],
    ['Visa sponsorship: We do sponsor visas! However, we are not able to successfully sponsor visas for every role and every candidate.', 'yes'],
    ["We do sponsor visas! However, we aren't able to successfully sponsor visas for every role.", 'yes'],
    ["Unfortunately we aren't able to sponsor visas.", 'no'],
    ['Authorization to work in the U.S. without employer sponsorship of a Visa A Workplace For All At Acme, we believe in teams.', 'no'],
    ['We are currently unable to sponsor or transfer work authorization for all jobs.', 'no'],
    ['The employer does not guarantee sponsorship of employment visas for this position.', null],
    ["We sponsor H1B, O1, EB1 and more. We can't guarantee sponsorship for every role, but we'll make every reasonable effort.", 'yes'],
  ])('%s → %s', (text, want) => expect(visaSponsorship(text)).toBe(want));
});

const level = (t: string) => requiredDegree(classifyLines(`Requirements:\n- ${t}`));
describe('the degree a posting asks for', () => {
  it.each([
    // Only the extra is preferred.
    ["Bachelor's degree in Accounting or Finance, CPA preferred", 2],
    ["Bachelor's degree required; advanced degree preferred", 2],
    ["Bachelor's degree in Finance (MBA preferred)", 2],
    ["Master's degree in Speech-Language Pathology is required", 3],
    ['Masters of Social Work', 3],
    ['BS, MS, or PhD in Computer Science', 2],
    ['BS/MS in Engineering', 2],
    // Still preferred as a whole.
    ["Bachelor's degree preferred", null],
    ["Bachelor's degree in Accounting preferred, CPA a plus", null],
    // An intern still in school, the employer's own programs, and what is no ask.
    ['Currently pursuing a PhD in Machine Learning or a related field', null],
    ['Must be enrolled in a BS, MS or PhD program in Computer Science', null],
    ['Experience recruiting from top MBA programs', null],
    ['Two years in banking followed by an MBA or time in industry', null],
    ['The university offers certificates, associate, bachelor and master degree programs', null],
    ["A bachelor's degree and prior legal education are not required.", null],
    ["Master's degree in Civil Engineering (a plus but not required)", null],
    ['Graduate degree (Ph.D. preferred) in Statistics or a related discipline', null],
    ['Ph.D. or other advanced technical degree is a plus', null],
    ["An Associate of Applied Science degree is preferred. Ideal degrees include Associate of Applied Science in aviation maintenance.", null],
    ["Requires a Bachelor's degree in a human services field; social work preferred or 2 years of case management experience", null],
    ['Two years of study at a college; or obtain an Associate’s Degree (or higher); required.', null],
    ['PhD in Physics or relevant academic or teaching experience', null],
    ['Juris Doctorate with a minimum of 8 years of relevant work experience', null],
    ['Completion of an associate, baccalaureate, or master’s degree program in Nursing', 1],
    ['You have earned your B.S. and/or M.S. (an advanced degree such as a Ph.D. is a plus).', 2],
    ['Chemistry or a related discipline; Ph.D. preferred.', null],
    ["Associate's degree required; Bachelor's degree preferred.", 1],
    ["Bachelor's degree and 2+ years of recruiting experience; or associate degree and 3+ years of experience; or 4+ years of professional experience as a recruiter in lieu of a degree", null],
    ['Advanced degree and 4+ years of experience; or bachelor’s degree and 6+ years of experience; or 10+ years of experience', null],
    ['An associate or bachelor’s degree in nursing required', 1],
    ['A Ph.D. (or international equivalent) in Mathematics from an accredited institution by the start date.', 4],
    ["Bachelor's degree in Education; or a Master's degree in any field.", 2],
  ])('%s → %s', (text, want) => expect(level(text)).toBe(want));
});

describe('titles that say the job ends, or its hours', () => {
  it.each([
    'Avionics Technician - 1st Shift (Contract)', 'Medical Assistant Float (Seasonal)', 'Seasonal Truck Driver', 'Temporary Position: Front Desk', 'Temp-QC Analyst', 'RN-Seasonal',
    'Temp Bellperson (On-Call)', 'Platform Triage Associate I - Contract', 'Sales Associate - Mens, Full Time - King of Prussia (TEMP)', 'Receptionist | Temporary', 'AI Forward Deployed Engineer (Contract) / Remote',
    'Contract Software Development Engineer in Test - Subscriptions (6 month contract)', 'Accountant - Contract to Hire', 'Driver – Full-Time Temporary', 'Contract Recruiter', 'Technical Recruiter (Temporary / 3-Month Contract)', 'Membership Recruiter - TEMP', 'Miscellaneous Temp - Facility Worker', 'Miscellaneous Temp. - Community Services Asst. I', 'Physical Therapist - Temp FT', 'Beach Busser (Seasonal & Part Time)', 'Seasonal Program Staff (Fall & Spring)', 'Driver Contractor', 'Research Temp Pool-Internal Medicine', 'O26/27 Temp Hourly Special Ed. Assistant', 'Onsite Contract Kinyarwanda Interpreters', 'Contract Business Analyst Lead', 'Freelance Writer', 'Contract Specialist (Temporary)', 'Delivery Driver (1099)',
  ])('%s is temporary', (title) => expect(isTemporary(title)).toBe(true));
  it.each([
    'Contract Specialist', 'Compliance Contract Specialist', 'Contract Manager/Administrator', 'High-Temp Composites Engineer', 'Grant and Contract Administrator III', 'Recruiter, Seasonal & Early Careers Associate',
    'Temporary Structures Engineer', 'Senior Contracts Manager', 'Temperature Control Technician', 'Seasonal Hiring Manager', 'Government Contract Accountant', 'Permanent Contract - Assistant Store Manager', 'Contract Modeling Analyst', 'Part-Time Contract Security Officer (CSSO)', 'Principal Materials Engineer, High-Temp Composites', 'Contract Manufacturing Engineer', 'Contractor Sales Representative',
  ])('%s is not', (title) => expect(isTemporary(title)).toBe(false));
  it('reads full or part time from the title', () => {
    expect(typeFromTitle('Part-Time Ophthalmic Technician (Mondays, Tuesdays and Thursdays)')).toEqual({ full: false, part: true, contract: false });
    expect(typeFromTitle('Dentist - Dunwoody (Full time/ Part time)')).toEqual({ full: true, part: true, contract: false });
    expect(typeFromTitle('Certified Nursing Assistant PRN')).toEqual({ full: false, part: true, contract: false });
    expect(typeFromTitle('MRI Tech - Per Diem')).toEqual({ full: false, part: true, contract: false });
    expect(typeFromTitle('RN NICU PT Days')).toEqual({ full: false, part: true, contract: false });
    expect(typeFromTitle('Security Officer - Security - Evenings - FT')).toEqual({ full: true, part: false, contract: false });
    expect(typeFromTitle('Cashier (FT/PT)')).toEqual({ full: true, part: true, contract: false });
    expect(typeFromTitle('PT/FT Candy Store Associate')).toEqual({ full: true, part: true, contract: false });
    expect(typeFromTitle('Physical Therapist, PT - Home Visits')).toBeNull();
    for (const t of ['EMT Basic (Nights) FT', 'Forklift Operator FT', 'CNA 2-10p FT']) expect(typeFromTitle(t), t).toEqual({ full: true, part: false, contract: false });
    for (const t of ['Product Demonstrator PT', 'CNA - PT', 'Custom Framing PT', 'Janitorial Cleaner (PT)']) expect(typeFromTitle(t), t).toEqual({ full: false, part: true, contract: false });
    for (const t of ['Nurse Practitioner (PT or FT)', 'Care Partner (PT & FT)']) expect(typeFromTitle(t), t).toEqual({ full: true, part: true, contract: false });
    for (const t of ['Home Health PT', 'Outpatient Specialist, PT', 'Lead PT', 'Physical Therapist (PT)', 'Glazier, up to 20 FT']) expect(typeFromTitle(t), t).toBeNull();
    expect(typeFromTitle('PT Days Physical Therapy Aide')).toBeNull();
    expect(typeFromTitle('Driver - FT Worth')).toBeNull();
    expect(typeFromTitle('Admissions Advisor, Full-Time MBA Program')).toBeNull();
    expect(typeFromTitle('Software Engineer')).toBeNull();
  });
});

describe('years that are not asked of the person', () => {
  it.each([
    ['Requirements:\n- Have completed at least two years of undergraduate studies\n- Minimum GPA of 3.5', null],
    ['Requirements:\n- Have completed at least two years of your undergraduate degree', null],
    ["Requirements:\n- Eligible master's students must have fewer than two years of relevant, full-time work experience.", null],
    ['Requirements:\n- 2+ years of experience with HVAC maintenance (commercial preferred).', 2],
    ['Requirements:\n- 3–4 years of sales experience (equipment sales experience is a plus)', 3],
    ['Requirements:\n- A BA/BS degree, plus 6-10 years of relevant work experience (previous agency experience preferred, but not required)', 6],
    ['About you:\n- 1-3 years of professional experience -- ideally in some type of sales-related role', 1],
    ['Requirements:\n- 3 years of experience (preferred)', null],
    ['Requirements:\n- Ideally 3+ years of experience in sales', null],
    ['Requirements:\n- 2+ years of relevant professional experience preferred.', null],
    ['Requirements:\n- A hands-on person with no less than 2 years of practical restaurant experience.', 2],
    ['Requirements:\n- 5+ years of university relations, early career recruiting, or intern program management experience', 5],
    ['Requirements:\n- Zero to two years of related experience.', 0],
    ['Requirements:\n- At least 3 years of licensed driving experience required.', null],
    ["- Valid Driver's License for a minimum of two years with a good driving record.", null],
    ['Requirements:\n- 3 years of driving experience with a CDL', 3],
    ['Requirements:\n- Up to three years of commercial lines experience', null],
    ['Education: Less than ten (10) years work experience - must have a degree', null],
    ['Requirements:\n- 1--5 years of experience performing drafting', 1],
    ['Requirements:\n- Must have completed at least 2 years of post-secondary education from an accredited program.', null],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('a wish is no demand', () => {
  it.each<[string, number | null]>([
    ['- Two years of experience in a management or leadership role within a restaurant or retail environment preferred.', null],
    ['- One year of work experience in a human services or treatment-related setting (preferred)', null],
    ['At least one year of hospital nursing and geriatric psych experience is preferred.', null],
    ['- 5–10 years of experience in electrical engineering with a focus on electronics design (preferred)', null],
    ['- 2+ years of experience in small animal general practice or emergency medicine (completion of 1 year rotating internship desired)', 2],
    ['- 3 years of experience in the accounting department of a large company and a CPA license preferred', 3],
    ['- Minimum of 3 years of experience in accounting is required and nonprofit work preferred', 3],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));

  it('experience that is only a plus leaves the job open to beginners', () => {
    const yes = ['- Previous housekeeping experience is a plus but not required.', '- Experience is preferred but not required.', 'Previous experience as a caregiver is preferred, but not required.', '• Prior kitchen experience helpful, not required'];
    const no = ['- Nissan experience is a PLUS, but not required', '- Leadership experience is a plus, but not required', '- Experience is preferred', '- Previous experience is a plus but not required.\n- Proven experience closing deals'];
    expect(yes.map(experienceIsAPlus)).toEqual(yes.map(() => true));
    expect(no.map(experienceIsAPlus)).toEqual(no.map(() => false));
    expect(needsNoExperience('Ability to lift heavy objects.\nNo experience requirements.', null)).toBe(true);
    expect(needsNoExperience('You cannot do this job with no trucking knowledge at all.\nExperience is not required to apply.', null)).toBe(false);
  });
  it('a posting that calls its own job entry level is believed', () => {
    const yes = ['This entry-level position will play an important role in supporting the team.', 'This is an entry level role with a path for advancement.', '- Entry-level position',
      'The Universal Banker is an entry level position responsible for helping customers.', 'Functions in an entry-level position, with an increasing degree of proficiency.', 'The Training Program is an accelerated, entry-level position designed to prepare you.',
      'We have an immediate full-time opening for an entry-level, Branch Safety Inspector.', 'Northwind is seeking an entry-level Geologist.', 'This role is ideal for entry-level candidates.', 'Entry-level candidates are also encouraged to apply!', '- Entry-level friendly with paid training',
      'Job Segmentation\nEntry Level', 'Employment Type: Full-Time, Entry-level', 'Seniority level: Entry-Level'];
    const no = ['Whether you are seeking entry-level employment or a new challenge, we train you.', 'We are looking for entry-level and experienced drivers alike.', 'Experience: Entry level sales background essential', 'Must complete the Entry-Level Driver Training when required.', 'A nurse who has completed an entry level Nursing education program.', 'Trains and supervises entry-level trainees.',
      'You will supervise entry-level staff.', 'This is not an entry-level position.', 'We hire at every level, entry level included.'];
    expect(yes.map(saysEntryLevel)).toEqual(yes.map(() => true));
    expect(no.map(saysEntryLevel)).toEqual(no.map(() => false));
  });
});

it('reads part-time and temporary in titles where the words stand for the job', () => {
  expect(typeFromTitle('Part-Time Student - Manufacturing Engineering')).toMatchObject({ part: true });
  expect(typeFromTitle('Part-time Student Recruiter')?.part ?? false).toBe(false);
  for (const t of ['Long Term Substitute - Grade 4', 'Long-Term Math Substitute Teacher', 'LONG TERM SUB - English Teacher', 'Music Teacher (Leave Replacement)', 'Temporary Merchandise Associate', 'Temporary Help Pool - HVAC Technician', 'Seasonal Inventory Runner', 'ADKX Seasonal Exhibit Assistant']) expect(isTemporary(t), t).toBe(true);
  for (const t of ['Substitute Teacher', 'Long Term Care Nurse', 'Long Term Disability Specialist', 'Associate Buyer (Seasonal Decor)', 'Seasonal Merchandise Planner', 'Temporary Structure Installer', 'Temporary Housing Inspector']) expect(isTemporary(t), t).toBe(false);
});

describe('"No experience required" beside a line that asks for some', () => {
  it.each([
    ['0-2 years of experience.\n- Proven experience in cold calling and lead generation', 0],
    ['Entry level, no experience required.\n- Previous manufacturing experience required', null],
    ['0-2 years in a hospital.\n- Phase 1 PACU experience required', 0],
    ['0-3 years.\nMust have experience with CFR DOT Part 192.', 0],
  ])('%s', (text, years) => expect(needsNoExperience(text, years)).toBe(false));
  it.each([
    ['- 0-2 years of phlebotomy experience required', 0],
    ['0-1 years of experience.\n- Demonstrated experience (projects, internships, coursework) in a programming language', 0],
    ['No experience required.\nWork Experience Required: none', null],
    ['No restaurant experience required, we will train you.', null],
    ['0-1 years.\n- Must have 0-1 years of related experience', 0],
  ])('still: %s', (text, years) => expect(needsNoExperience(text, years)).toBe(true));
});

describe('a year or two that school may count toward', () => {
  it.each([
    '- 2+ years of research or development experience in antennas (internship and thesis work acceptable)',
    '- 1+ years of experience in related field and/or strong internship experience',
    '- 1+ years in manufacturing via professional work experience, project/research-based student experience, or a combination of both',
    '- 1+ years of work/internship experience in planning',
    '- 1-2 years of internship or full-time experience at a bank',
  ])('%s', (text) => expect(countsStudentYears(`Requirements:\n${text}`)).toBe(true));
  it.each([
    '- 2+ years of professional (non-internship) software development experience',
    '- 12 years of experience or internships',
    "- 1+ year in a quota-carrying role (internships don't count)",
    '- 1 year experience in an academic or non-academic research organization is required',
    '- 2 years managing interns or co-ops',
    '- 2 years of work experience, not including internships',
    '- 2 years of retail experience',
  ])('not %s', (text) => expect(countsStudentYears(`Requirements:\n${text}`)).toBe(false));
});
