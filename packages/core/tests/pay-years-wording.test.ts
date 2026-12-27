import { describe, expect, it } from 'vitest';
import { extractYearsRequired, needsNoExperience } from '../src/discovery/normalize.ts';
import { parsePay } from '../src/discovery/pay.ts';

const pay = (t: string) => {
  const p = parsePay(t);
  return p ? `${p.min}-${p.max}/${p.period}` : '';
};

describe('a line that ends in "Required" or "Preferred" after a full stop', () => {
  it.each<[string, number | null, boolean]>([
    ['Work Experience\n- No experience. Required or\n- 1 year of acute care experience. Preferred', null, true],
    ['Work Experience\n- 1 year. Relevant experience. Required', 1, false],
    ['- 5 years of sales experience. Preferred candidates live nearby.', 5, false],
    ['- 5 years of sales experience.\nPreferred\n- An MBA', 5, false],
  ])('%s', (text, years, none) => {
    expect(extractYearsRequired(text)).toBe(years);
    expect(needsNoExperience(text, extractYearsRequired(text))).toBe(none);
  });
});

describe('pay, however the posting writes the range', () => {
  it.each([
    // The unit after both ends: only the low end used to be read.
    ['Pay: $25/hr - $30/hr', '25-30/hour'],
    ['$25.00/hour to $30.00/hour', '25-30/hour'],
    ['An hourly rate which ranges between $18/hr. and $24/hr. depending on experience', '18-24/hour'],
    ['Pay $18 per hr. to $24 per hr.', '18-24/hour'],
    ['$25 per hour to $30 per hour', '25-30/hour'],
    ['$120,000.00/yr - $150,000.00/yr', '120000-150000/year'],
    ['$120,000 USD - $150,000 USD', '120000-150000/year'],
    ['USD 120,000 - 150,000', '120000-150000/year'],
    ['US$120,000 - US$150,000', '120000-150000/year'],
    ['Between $120,000 and $150,000 per year', '120000-150000/year'],
    ['from $120,000 up to $150,000', '120000-150000/year'],
    // Still read as before.
    ['$45 - $55 an hour, W2', '45-55/hour'],
    ['$20-25/hr', '20-25/hour'],
    ['$150,000 - $180,000 plus bonus', '150000-180000/year'],
    ['Insurance Agent pay: $50,000 - $70,000', '50000-70000/year'],
    ['Loan Officer, $60,000 - $90,000', '60000-90000/year'],
    ['Range $60,000 - $80,000. New York: $70,000 - $95,000', '60000-80000/year'],
    // Seen in the saved crawl.
    ['Pay: $16.00 per hour - 401(k) - Health', '16-16/hour'],
    ['Pay: $40.00 / hour - 401(k) with match', '40-40/hour'],
    ['The hourly range for this role is $30.00–$35.00.', '30-35/hour'],
    ['Hourly: $50.00- $85.00', '50-85/hour'],
    ['The hourly range is $45 hr to $57.50 hr', '45-57.5/hour'],
    ['The base salary range is $170 - $190k', '170000-190000/year'],
    ['Compensation: $210-$270k base', '210000-270000/year'],
    ['Pay & Bonuses: - $28 - $38/hour (base pay plus tips)', '28-38/hour'],
    ['Base Salary Range: $80,000–$90,000 Equal Opportunity Employer', '80000-90000/year'],
    ['Compensation - $137,000 - $190,000 Additional Information', '137000-190000/year'],
    ['$120,000 - $140,000 ABOUT US', '120000-140000/year'],
    ['$60,000 - $70,000 annual salary', '60000-70000/year'],
    ['$220,000 - $330,000 USD annually', '220000-330000/year'],
    ['The salary range is $115,000–$145,000, depending on experience', '115000-145000/year'],
    ['Salary $95,000, plus benefits', '95000-95000/year'],
    ['relocation assistance Salary: $180,000-$220,000', '180000-220000/year'],
    ['from Seed through Series C startups COMPENSATION $160,000–$210,000 + equity', '160000-210000/year'],
    ['a relocation budget of $20,000 - $30,000', ''],
    ['Pay: $300 - $400 per day', ''],
    ['Pay is $50-$65 per completed session', ''],
    ['Brands commit $20K to $100K a month', ''],
    ['Deals typically between $50K and $250K', ''],
    ['Coached deals in the $100K to $500K+ ACV range', ''],
    ['closing net-new deals at $20k-$100K+', ''],
    ['Salary range is $900,000-110,000 annually', ''],
    ['Salary Range: $80,0000 - $90,000', ''],
    ['The range for this role is $210,00 to $280,000', ''],
    ['the estimated pay rate is $725,000 ISK per month', ''],
    // Dollars, but not US ones.
    ['CAD $120,000 - $150,000', ''],
    ['$120,000 - $150,000 CAD', ''],
    ['C$120,000 - C$150,000', ''],
    ['A$120,000 - A$150,000', ''],
    ['Canada: $90,000 - $110,000 CAD. US: $120,000 - $150,000 USD', '120000-150000/year'],
    // Dollars, but not pay.
    ['Manage $100,000 - $500,000 contracts', ''],
    ['Close deals of $50,000-$200,000', ''],
    ['Approve loans from $50,000 to $250,000', ''],
    ['$50,000 - $100,000 life insurance', ''],
    ['Close deals of $50,000-$200,000. Salary: $80,000 - $90,000', '80000-90000/year'],
  ])('%s → %s', (text, want) => expect(pay(text)).toBe(want));
});

describe('years of experience, however the posting writes them', () => {
  it.each([
    ['5 yrs experience', 5],
    ['minimum 2 yrs. experience', 2],
    ['3 or more years of experience', 3],
    ['three to five years of relevant experience', 3],
    ['two or three years of experience', 2],
    ['3+ years of experience required, 5+ years of experience preferred', 3],
    ['2+ years of experience. Preferred: 6+ years of experience', 2],
    ['Ideally 4+ years of experience', null],
    ['2-4 years experience', 2],
    ['5+ years of experience, and 2+ years of Python experience', 5],
    ['Our company has over 30 years of experience', null],
    ['Must be 18 years of age or older', null],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('pay next to words about deals or bonuses', () => {
  it.each([
    ['Experience supporting partnership deals. The salary range for this role is $115,000-$135,000 per year plus equity.', 115000, 135000],
    ['supporting enterprise partnership deals\nThe salary range for this role is $115,000-$135,000 per year', 115000, 135000],
    ['The expected salary and bonus range for this position is $180,000 - $240,000 annually.', 180000, 240000],
  ])('%s', (text, min, max) => expect(parsePay(text)).toMatchObject({ min, max, period: 'year' }));
  it.each(['Personally scaling approximately $50K-$250K+ per month in paid media', 'Our deals typically land between $50,000 and $100,000', 'A signing bonus of $20,000 - $30,000'])('is not read from: %s', (text) => expect(parsePay(text)).toBeNull());
});

describe('years asked for without the word "experience"', () => {
  it.each([
    ['WHAT YOU’LL BRING\n- 8+ years in marketing, including 3+ years leading a marketing function.', 8],
    ['- 5+ years of product management, including at least 2 years shipping agents', 5],
    ['- You have 3+ years in a customer-facing role, ideally while carrying a quota.', 3],
    ['- 2–5 years in healthcare operations, practice management or credentialing', 2],
    ['Qualifications\n- Tenure: 15+ years in embedded or firmware engineering', 15],
    ['- Strong engineering fundamentals: 5+ years building and operating production systems', 5],
    ['- Customer Success track record: You have three or more years as a CSM in B2B SaaS', 3],
    ["a related field, with 5+ years (Bachelor's) or 3+ years (Master's) designing production tooling", 5],
    ['a strong commercial foundation (8+ years in key account management or similar roles)', 8],
    ['- 6+ years engineering, most of it backend', 6],
    ["You've spent 3+ years managing user acquisition campaigns", 3],
    ['We are looking for someone with 4+ years in FP&A', 4],
    ['We welcome applicants with 0–2 years of relevant experience', 0],
    ['Requirements\nBachelor’s degree\nMBA preferred\n5+ years in enterprise networking\nSpanish a plus\n2+ years of retail experience', 5],
    // Not an ask.
    ['Ryan (CTO) spent almost ten years leading engineering at a search company', null],
    ['Adaptive has spent four years building a platform', null],
    ['- Valid license with at least 5 years of driving history', null],
    ['Before joining, I spent 15 years in recruiting', null],
    ['On the list for four years in a row and teaming up with partners', null],
    ['- 1 month paid sabbatical after 5 years of service', null],
    ['- Paid Sabbatical Leave after 5 years of employment.', null],
    ['- Certified as a Great Place to Work – 3 years in a row and counting!', null],
    ['- 10+ years in the industry!', null],
    ['We spent 4 years building proprietary rails', null],
    ['Starting with MSPs, we’ve spent five years perfecting accounts receivable', null],
    ['Our founding team has 10 years of experience', null],
    ['Supervise children ages 3 to 6 years in daily routines', null],
    ['recent clinical practice in the US (within the last 2 years) with patients', null],
    ['Ideally 1–2 years in operations at a startup', null],
    ['Preferred Qualifications:\n- 5+ years previous maintenance experience in a plant', null],
    ['Requirements:\n- 2+ years in retail\nPreferred Qualifications:\n- 5+ years in retail', 2],
    ['Minimum of 24 months of experience in a kitchen', 2],
    ['18+ months of warehouse experience', 1],
    ['High school diploma or 6-12 months of related experience', null],
    ['GED; or six to 12 months related experience', null],
    ['A 12 month contract. 6 months of experience', null],
    ['Requires at least two (2) full years of nursing experience', 2],
    ['3+ YOE in backend work', 3],
    ['Deep engineering experience. 10+ years building software', 10],
    ['2-3 years of licensing experience ideally related to consumer lending', 2],
    ['Degree, highly preferred and a minimum of two years of experience managing people', 2],
    ['Minimum of 1 year in service department', 1],
    ['4 years in service with us', null],
    ['3 to 5 yrs exp in sales', 3],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('jobs that need no experience', () => {
  const none = (text: string) => needsNoExperience(text, extractYearsRequired(text));
  it.each([
    'No prior experience required.',
    'No experience necessary - we will train you.',
    'No prior sales experience is necessary; training is provided.',
    'No experience? No problem!',
    'No experience or certifications required.',
    'Requirements:\n- Experience not required',
    'Previous experience is not required, but a good attitude is.',
    'Prior professional experience is not required.',
    '- 0-2 years of experience in customer service',
    '- 0 to 1 year of laboratory experience',
  ])('yes: %s', (text) => expect(none(text)).toBe(true));
  it.each([
    'We are a friendly team.',
    'No Kubernetes experience required.',
    'Insurance experience is not required. We teach that.',
    '- 3+ years of sales experience\n- No management experience required',
    '- 2+ years of experience\nNo prior industry experience required.',
    '- Interest in hardware and chip design (no prior experience required).',
    'Training on the AI-enabled tools we use. No prior experience is needed.',
    'No prior industry experience required.\n- Proven track record and proven sales experience',
    'Candidates with no experience will not be considered.',
  ])('no: %s', (text) => expect(none(text)).toBe(false));
});

describe('years by degree, and the company\'s own years', () => {
  it.each([
    ["- Bachelor's degree and 7+ years of relevant experience or high school diploma and 13+ years of relevant experience", 7],
    ["- Bachelor's degree with 9 years of relevant experience OR a Master's degree with 7 years of relevant experience", 9],
    ["- Bachelor's degree with 11 years of relevant experience\n- Associates degree with 13 years of relevant experience", 11],
    ['- 7 years of experience with a graduate degree, or at least 13 years of related experience without a degree', 7],
    ["- PhD and 2 years of experience, or Master's and 5 years of experience", 2],
    // One degree beside several amounts is not a choice: the largest still counts.
    ["- Bachelor's degree\n- 5+ years of experience in marketing\n- 2+ years of experience with SQL", 5],
    ["- Bachelor's degree and 4+ years of experience, or a Master's and 2+ years of experience\n- 6+ years of experience leading teams", 6],
    ['Based in Sacramento. With over 11 years experience, Acme specializes in growing. We are hiring.', null],
    ['With 5+ years of experience, you will lead the team.', 5],
    ['With over 15 years of proven success and exceptional past performance, we help clients.', null],
    ['With over 5 years of experience, the ideal candidate leads the team.', 5],
    ['We employ 1000 people, with many having 10+ years of experience with us!', null],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('years written other ways', () => {
  it.each([
    ['- Requires a minimum of 1.5 to 2 years of plumbing experience.', 1],
    ['- Approximately 10+ or more years of communications experience in biotechnology', 10],
    ['Experience: 4+ years\nWork Authorization: US Citizens', 4],
    ['Years of Experience: 5+\nLocation: Austin', 5],
    ['Experience Level: 3-5 years', 3],
    ['Experience: 2 years preferred', null],
    ['Requirements\n- Previous home care experience of 1+ years.', 1],
    ['- Proven experience ( 5 - 7 years ) as a Technical Project Manager', 5],
    ['Experience:\n- Caregiving: 1 year (Required)\n- Driving: 2 years (Preferred)', 1],
    ['- Must be a minimum of 21 years at the time of hire', null],
    ['Our experience of 25 years sets us apart.', null],
    ['Work experience: a plus\n5 years ago we began', null],
    ['- 5+ years post-undergrad at a top strategy firm', 5],
    ['- At least one year post-high school', null],
    // Read from 90 postings that asked for years and showed none.
    ["- A bachelor's degree and 4+ years as a Global Mobility Specialist or in a similar role", 4],
    ['- BS in Electrical Engineering (MS preferred) and 5+ years of hands-on hardware design', 5],
    ['We are searching for a Chief of Staff with 5-10+ years of leadership experience.', 5],
    ['- Partnering with a sales organization, typically 10+ years.', 10],
    ["- You've managed a real team. 2+ years leading direct reports in retail.", 2],
    ['- New home sales experience for at least 3 years', 3],
    ['- A minimum of 5 years, in effective supervision of personnel', 5],
    ['- At least two years of employment working with animals required', 2],
    ['• College degree is preferred and 3-5+ years minimum of commercial sales experience', 3],
    ['- Years of Experience: 2+ Travel: 10%', 2],
    ['Family owned. 14 years serving Ohio families.', null],
    ['Typically 5 years of service earns a sabbatical', null],
    ['The contract is typically 2 years.', null],
    ['Analysts stay in the role for a minimum of two years, assuming satisfactory performance.', null],
    ['Duration: 1 years, with 4 optional years', null],
    ['Requirements:\n- 3+ years directly supervising production teams', 3],
    ['Requirements:\n- 2+ years pharmaceutical sales', 2],
    ['Requirements:\n- Prior veterinary work (minimum 2 years)', 2],
    ['Requirements:\n- 3-5 years minimum in continuous improvement', 3],
    ['Requirements:\n- Typically, 2–4 years in a technical implementation role', 2],
    ['Requirements:\n- PhD + 6-10 years in analytical chemistry', 6],
    ['Requirements:\n- PhD + 2 years, MS + 5 years, or BS + 7 years in Computer Science', 7],
    ['Requirements:\n- 2 years high school education', null],
    ['Requirements:\n- 3 years of clean driving record', null],
    ['Requirements:\n- Willing to take a 7 year background check', null],
    ['Requirements:\n- Valid license for 3 years minimum', null],
    ['Requirements:\n- 2+ years of plumbing preferred', null],
    ['Requirements:\n- Minimum of one year medical-surgical nursing preferable, but not essential.', null],
    ['Requirements:\n- Minimum 2 years freedom from chemical dependency (required)', null],
    ['Requirements:\n- 3 Year Motor Vehicle Report must be provided.', null],
    ['Requirements:\n- 2 year non-compete', null],
    ['Minimum Experience: 6+ Months', null],
    ['About us:\n- 8 years running as a best place to work', null],
    ['Clearance: No\nYears: 6 to 10+ years', 6],
    ['These are long transactions, typically 15 to 30 years, covering utility plants.', null],
    ['Experience:\n- (Preferred) 3 years of relevant experience', null],
    ['- A PhD with 3+ years of relevant work experience, or an MSc with 5+ years, in biomedical engineering', 3],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('years that are not an ask for work: a degree’s stand-in, school, a license, the owner', () => {
  it.each([
    ["Requirements:\n- At least 3 years of relevant experience, plus a Bachelor's degree (or 7 years of relevant experience in lieu of a degree)", 3],
    ['Requirements:\n- Three (3) years of experience in software development. Seven (7) years of experience in software development may be substituted in lieu of a degree.', 3],
    ["Requirements:\n- Valid driver's license with at least 5 years of driving experience", null],
    ["Requirements:\n- Manage your own route. Must have a valid Florida driver's license, at least 5 years of driving experience, and a clean driving record.", null],
    ['Requirements:\n- CDL license with 2 years of driving experience', 2],
    // The 15 years stand in for the degree; the three are asked of everyone.
    ["Qualifications\n- Education: Minimum of 15 years of accounting experience or a Bachelor's degree in finance.\n- Experience: Minimum of three years of audit experience", 3],
    ["Requirements:\n- 5 years of experience or a Bachelor's degree", 5],
    ["Requirements:\n- Bachelor's degree and 5 years of experience or a Master's degree\n- 2 years of leadership experience", 5],
    // How long someone has had a license is not work they have done, also in a driver's job.
    ['Drive railroad crews on their route. You must\n- Have a minimum of 3 years driving experience (personal or work-related)', null],
    ["Truck driver\n- Valid non-CDL driver's license with at least 2 consecutive years of licensed driving.", null],
    ['Requirements:\n- Unrestricted, valid NYS driver’s license for minimum of 1 year with a clean driving record', null],
    ['Delivery driver\n- Have at least one (1) year with an active driver’s license and driving experience', null],
    ['Requirements:\n- Valid driver’s license with at least 3 years of experience- not including the learner’s permit', null],
    ["Requirements:\n- Valid driver's license with 3 years of experience in warehousing", 3],
    ['Shuttle driver\n- 3 years of safe driving experience and a valid driver’s license required', 3],
    ['- Years of Experience: Required 2 years, Preferred 3-5 years experience as a Pharmacy Technician', 2],
    ['- 5 years (10 years preferred) of experience in office administration', 5],
    ['Delivery truck driver\n- 6 months minimum, 1 year preferred driving experience', null],
    ['Requirements:\n- At least one year of experience in health care, spa or customer service is preferred.', null],
    ['Experience\nOne year of customer service experience, sales and/or apartment leasing is preferred but not required', null],
    ['Qualifications\n- Minimum of 1–2 years of field experience in home care, hospice, or healthcare (preferred).', null],
    ['Qualifications\n- 3 years of nursing experience required, a second language is preferred but not required', 3],
    ['Qualifications\n- Minimum 3+ years of prior experience in Financial Planning & Analysis, Management Consulting, or Investment Banking, entertainment industry preferred but not required', 3],
    ['Qualifications\n- 5 years of accounting experience, CPA or MBA (preferred)', 5],
    ['Requirements:\n- 3 years of experience in sales, a degree is preferred.', 3],
    ['Requirements:\n- 5+ years of hands-on experience in sheet metal or process engineering, punching is preferred.', 5],
    ['Requirements:\n- 3 years of experience in sales, marketing or design. Spanish or French is preferred.', 3],
    ['PREFERRED QUALIFICATION\nEducation: High school diploma or G.E.D. equivalent.\nRelated Work Experience: At least 1 year of related work experience.\nSupervisory Experience: No supervisory experience.', null],
    ['Preferred Qualifications\n- Spanish\nEducation and Experience: 4 years of experience in sales', 4],
    ['Preferred Qualifications\nExperience: 2 years (required)', 2],
    ['Requirements:\n- Completed at least 2 years of relevant coursework', null],
    ['Requirements:\n- Minimum 2 years of ABET-accredited college education completed', null],
    ['Requirements:\n- 2 years of college or professional level football experience', 2],
    ['Requirements:\n- Three years of higher education academic advising experience is required', 3],
    ['Requirements:\n- 7+ years of experience in higher education advancement', 7],
    ['Requirements:\n- 10 or more years of related experience (or 18 years of experience can be substituted for degree)', 10],
    ["Requirements:\n- Bachelor's degree with a minimum of 5 years of tactical experience, or in lieu of degree, eight years of relevant experience", 5],
    ['Requirements:\n- Eight (8) years of additional relevant experience in lieu of a degree, with a minimum of five (5) years of relevant experience', 5],
    ['Dana Reyes brings more than ten years of agency ownership experience', null],
    ['The ideal candidate brings 5+ years of experience', 5],
    ["Requirements:\n- Bachelor's degree or 4 years of experience", 4],
    ["- Must have a Bachelor's Degree with 5 years, Master's Degree with 3 years, or in lieu of degree with 9 years of experience.", 5],
    ["Requirements:\n- Bachelor's degree, or 8+ years of professional field sales leadership experience\n- 4+ years of experience as a manager of managers", 4],
    ["Requirements:\n- Bachelor's degree and 3 years of experience, or 7 years of experience", 3],
    ['5 years of experience in sales. Education may be substituted for experience.', 5],
    ['Minimum Experience (Total Years): 15', 15],
    ['Experience (years): 6', 6],
    ['Qualifications:\n- 4 Year BA/BS or prior sales experience', null],
    ['Requirements:\n- 12+ years of drug development experience, or 10+ years with an advanced degree', 12],
    ['Requirements:\n- 5+ years of laboratory experience with a bachelor’s degree, or 3+ years with a master’s degree', 5],
    ['Requirements:\n- 8 years of experience with a masters degree or 10 years of experience with a bachelor’s', 10],
    ['Requirements:\n- 5 to 7 years of experience with a bachelor’s degree, or 7 to 10 years of experience without a bachelor’s degree', 5],
    ['Requirements:\n- 4 years BA experience', 4],
    ['Employees who have completed seven years of continuous full-time service are eligible for a paid sabbatical', null],
    ['Requirements:\n- 15-18 years old; no prior work experience required', null],
    ['The operation is led by Dr. Pat Example, owner and founder of Oakline Vets, who brings over 15 years of veterinary experience to the clinic.', null],
    ['Requirements:\n- Higher starting pay available for candidates with 5+ years of experience!', null],
    ['Requirements:\n- Valid license with a minimum 5 years driving history.', null],
    ['Requirements:\n- High school diploma and 3 years of experience in a retail environment OR 5 years of experience in a retail environment.', 3],
    ['Requirements:\n- 1 or more years’ experience as a facilities supervisor or 5 years’ experience in related positions', 1],
    ['Requirements:\n- 5+ years of experience in testing and 2 or more years of Python', 5],
    ['Requirements:\n- Must have a minimum of three-year food serving experience in a full-service environment.', 3],
    ['Requirements:\n- Minimum 3-year experience in accounting', 3],
    ['Requirements:\n- Associate degree from a two-year college or a 4-year degree or equivalent experience', null],
    ['We are building our 3-year growth plan and value experience.', null],
    ['Join our office for an engaging two-year experience.', null],
    ['What you bring\n- A track record of 10+ years in B2B marketing, including 5+ years leading a team that carried a target.', 10],
    ['Requirements:\n- At least 2 years of client service experience in an RIA or Broker/Dealer, strongly preferred.', null],
    ['Qualifications:\n- Minimum of two (2) years of construction, service, or sales experience preferred.', null],
    ['Qualifications:\n- 2 years of sales experience, fintech, or banking experience preferred.', 2],
    ['Qualifications:\n- One year of experience in a retail environment and six months supervisory experience preferred.', null],
    ['Qualifications:\n- 1 year of experience working in child care, daycare, or preschool settings is preferred', null],
    ['Qualifications:\n- 1-3 years’ experience providing direct care to multiple patients/residents preferred; previous experience in a nursing home desirable', null],
    ['Qualifications:\n- 3+ years as a product manager, prior experience in SWE, ML, or DS preferred.', 3],
    ['Qualifications:\n- 2 years of teller, sales, or related experience; cash handling preferred.', 2],
    ['Requirements:\n- Two years of experience as a phlebotomist or one year of experience as a technician, preferred.', null],
    ['Requirements:\n- Prefer minimum of 1-year clinical experience', null],
    ['Requirements:\n- High school diploma and two years of experience in finance (Prefer minimum of bachelor’s degree in related field).', 2],
    ['Requirements:\n- 5+ years of accounting experience, CPA, preferred', 5],
    ['Requirements:\n- 12+ years in device manufacturing, including significant time at a device maker, preferred', 12],
    ['Requirements:\n- Six months to one year related experience and/or training', null],
    ['New nurses will obtain their unit certification at 1 year of experience.', null],
    ['Certified in the specialty at 2 years of experience.', null],
    ['Certified nurse with 2 years of experience.', 2],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('years in a government announcement', () => {
  it.each([
    ['Retirement: Traditional federal pension (5 years vesting) and federal 401K with up to 5% in contributions', null],
    ['Non-US residency training programs followed by a minimum of three years of verified independent practice in the United States', null],
    ['Other residencies followed by a minimum of five years of verified practice in the United States', null],
    ['Three years of progressively higher level graduate education leading to a Ph.D. degree', null],
    ['Must have two years of post-licensure experience working in child care', 2],
    ['At least three years of experience in private practice', 3],
  ])('%s → %s', (text, years) => expect(extractYearsRequired(`Qualifications\n${text}.`)).toBe(years));
});

describe('one posting for several levels asks what its lowest level asks', () => {
  it.each([
    ['Requirements\n- Junior Level - 2+ years of related experience\n- Mid Level - 8+ years of related experience\n- Senior Level - 12+ years of related experience', 2],
    ['- Inspector Level I ($27.00-$39.00): 1-5 years’ experience in manufacturing\n- Inspector Level II ($36.50-$45.00): 5-10 years’ experience in manufacturing', 1],
    ['- Senior: Bachelor’s degree with 5+ years of relevant experience\n- Staff: Bachelor’s degree with 7+ years of relevant experience', 5],
    ['- Quality Inspector I: 1–3 years of inspection experience.\n- Quality Inspector II: 3–5 years of inspection experience.', 1],
    ['- Director: 10+ years in the industry, including 5+ years in project management\n- Senior Director: 15+ years of experience', 10],
    ['- Experienced, Level 3: 5+ years of related work experience\n- Lead, Level 4: 9+ years of related work experience', 5],
    ['Principal Systems Engineer: 5 years of experience\nSr Principal Systems Engineer: 8 years of experience', 5],
    // One level, or requirements that only start with such a word.
    ['- Certified Pharmacy Technician - NHA within 1 Year Required or\n- Certified Pharmacy Technician - PTCB within 1 Year Required', null],
    ['- Level 1 – Bachelor’s degree and one (1) year of investigative work; OR\n- Level 2 – Bachelor’s degree and two (2) years of investigative work', 1],
    ['- People leadership: 2+ years of experience\n- Backend engineering: 6+ years of experience', 6],
    ['- Senior level: 8+ years of experience in testing\n- 3+ years of experience with SQL', 8],
    ['- 8+ years of experience in testing\n- Lead experience: 2+ years', 8],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('years in unusual writing', () => {
  it.each([
    ['- 1,5+ years of experience in manual testing', 1],
    ['- At least [5] years of experience in software testing', 5],
    ['- 8-years’ experience developing test scripts', 8],
  ])('%s → %s', (text, want) => expect(extractYearsRequired(text)).toBe(want));
});

describe('pay a posting calls budgeted, or writes with a slash', () => {
  it.each([
    ['Compensation for the position is budgeted for $55,000 to $65,000', '55000-65000/year'],
    ['Our budget for this role is $135,500 – $159,500 depending on experience.', '135500-159500/year'],
    ['The budgeted pay for this position is $120,305-$165,000 per annum.', '120305-165000/year'],
    ['Compensation of $71,000-$80,000/salary based on position', '71000-80000/year'],
    ['You will manage a budget of $135,500 to $159,500.', ''],
    ['Pay: $800-$1,000/shift', ''],
  ])('%s → %s', (text, want) => expect(pay(text)).toBe(want));
});
