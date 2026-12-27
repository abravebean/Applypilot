import { describe, expect, it } from 'vitest';
import { findBlockers, requiredDegree } from '../src/ranking/blockers.ts';
import { classifyLines } from '../src/ranking/sections.ts';

const lines = (text: string) => [{ text, context: 'required' as const }] as Parameters<typeof requiredDegree>[0];

describe('the degree a posting asks for, however it is written', () => {
  it.each([
    ['BA/BS required', 2],
    ['BSN required', 2],
    ['4-year degree', 2],
    ['Four year college degree required', 2],
    ['Undergraduate degree in business', 2],
    ['Masters required', 3],
    ['Associates degree', 1],
    ["Bachelor's degree in CS", 2],
    // Not a requirement.
    ["Tuition reimbursement for bachelor's degrees", null],
    ["We offer scrum master's training", null],
    ['BSN preferred', null],
    ['4-year degree or equivalent experience', null],
    ['Our bachelor party guests', null],
    ['She masters required skills quickly', null],
  ])('%s → %s', (text, want) => expect(requiredDegree(lines(text))).toBe(want));
});

describe('blockers, however they are written', () => {
  it.each([
    ['No clearance required', ''],
    ['A security clearance is not required', ''],
    ['Handle customs clearance required for imports', ''],
    ['TS/SCI required', 'clearance'],
    ['Requires an active Secret clearance', 'clearance'],
    ['Does this position require a security clearance?: No', ''],
    ['U.S. Citizenship Required / No Active Clearance Required', 'citizenship'],
    ['Security Clearance: None', ''],
    ['Security Clearance:\n- Not required', ''],
    ['Security Clearance:\n- Secret', 'clearance'],
    ['Security Clearance: Secret', 'clearance'],
    ['Requirements\n- Bachelor’s or experience equivalency', ''],
    ['U.S. Persons only (ITAR)', 'citizenship'],
    ['Must be a U.S. person', 'citizenship'],
    ['Visa sponsorship is not available', 'sponsorship'],
    ['Sponsorship not provided', 'sponsorship'],
    ['We are unable to sponsor visas', 'sponsorship'],
    ['Must be authorized to work in the U.S. without sponsorship', 'sponsorship'],
    ['Applicants must not now or in the future require sponsorship', 'sponsorship'],
    ['Benefits include, but are not limited to, employer-sponsored health insurance', ''],
    ['We do not charge for company-sponsored lunches', ''],
    ['We will sponsor visas', ''],
    ['Qualifications\n- Bachelor Degree in Safety or 1-3 years Safety experience - Required', ''],
    ['Qualifications\n- Bachelor’s degree in Business or two to four years of experience', ''],
    ['Qualifications\n- Bachelor’s degree in Business and 1-3 years of experience', 'degree'],
    ['Qualifications\n- 2–5 years of quality experience with a technical bachelor’s degree, or 1–3 years with a master’s degree', 'degree'],
  ])('%s → %s', (text, want) => {
    expect(findBlockers(text.split('\n').flatMap(lines), { requiresSponsorship: true }).map((b) => b.kind).join()).toBe(want);
  });
});

// Read on 1,182 public testing postings, beside the private bot's own rules: each showed what the other missed.
describe('a clearance or citizenship demand is told from a mention', () => {
  const kinds = (text: string) => findBlockers(classifyLines(text), { requiresSponsorship: true }).map((b) => b.kind).join();
  it.each([
    'Requirements\n- Active Secret or higher',
    'Requirements\n- Ability to obtain and maintain a Public Trust',
    'Requirements\n- Interim DoD Secret is enough to start',
    'Clearance: DOD Secret or Higher',
    'Required Clearance: Top Secret\nCertifications: none',
    'Nice to have\n- Knowledge of Selenium\nThe candidate must have the ability to obtain and maintain a Secret security clearance.',
    'Nice to have\n- Knowledge of Selenium\nSecurity Clearance:\n- Active TS/SCI with polygraph',
  ])('asks for a clearance: %s', (text) => expect(kinds(text)).toBe('clearance'));
  it.each([
    'Requirements\n- An active clearance may provide the opportunity for you to work on sensitive missions',
    'Those with an active clearance will receive a 10% differential.',
    'This requirement includes representations concerning security clearance status and level.',
    'For positions requiring a federal security clearance, your clearance level must be on your resume.',
    'Certain roles may also require US citizenship and the ability to obtain and maintain a security clearance.',
    'For U.K. roles: successful candidates must be eligible to obtain UK Security Clearance.',
    'Nice to have\n- Active Secret clearance',
    'A bachelor’s in computer science or a related field is ideal.',
    'Candidates should possess a bachelor’s degree in a STEM discipline however, years of experience may be substituted for a degree.',
    'Our education program helps employees get their degree.',
    'Must be a U.S. Citizen, Permanent Resident (Green Card holder), or otherwise authorized to work in the United States.',
  ])('asks for nothing: %s', (text) => expect(kinds(text)).toBe(''));
  it.each([
    'All applicants must be US persons within the meaning of ITAR.',
    'Due to ITAR regulations, this role is only open to US citizens and green card holders.',
    'This role is limited to U.S. citizens.',
  ])('asks for citizenship: %s', (text) => expect(kinds(text)).toBe('citizenship'));
  it.each([
    'To conform to U.S. Government export regulations, applicant must be a (i) U.S. citizen or national, (ii) U.S. lawful, permanent resident (aka green card holder), (iii) Refugee under 8 U.S.C. § 1157, or (iv) Asylee under 8 U.S.C. § 1158.',
    'You must possess U.S. Citizenship or be a U.S. National.',
    'You must be a U.S. Citizen to apply for this position. Males must be registered with Selective Service. Drug testing may be required.',
    'Must be a US Citizen or National Random drug testing may be required',
    'Who May Apply: US Citizens',
    'Requirements:\n- U.S. Citizenship.',
    'Requirements:\n- US Citizenship and an Active Secret clearance.',
    'Eligibility: US Citizen',
    'Clearance: US Citizens Only; must have an active Secret clearance.',
    'Our policy is to only hire “U.S. persons” who may see our technology.',
    'Due to ITAR regulations, Acme is only able to employ US Persons.',
    'Employment will be contingent upon the ability to prove that you meet the status of a U.S. Person.',
    'It requires access to export-controlled information or items that require “U.S. Person” status.',
    'A “U.S. Person” as defined by 22 C.F.R. §120.62 is required.',
    'Due to the nature of the work, U.S. Citizenship or Valid Permanent Resident status is required.',
    'Background check and proof of U.S. citizenship or legal resident alien status.',
    'This job requires a U.S. Person. US citizens, US nationals and US permanent residents are considered US persons.',
    'ITAR Regulations require all candidates be a US Citizen, US Permanent Resident, Political Asylee, or Refugee.',
    'AmeriCorps is open to U.S. citizens, nationals, or lawful permanent residents.',
    'For a security clearance, US Citizenship is Legally Required.',
    'Requirements:\n- U.S. person as defined by applicable ITAR regulations',
    'Requirements:\n- Are a U.S. citizen and able to obtain a clearance',
    'Must be a U.S. citizen and able to obtain a background check if required',
    'Nice to have:\n- SQL\nEligibility Requirements: US Citizen',
  ])('asks for citizenship, said another way: %s', (text) => expect(kinds(text)).toMatch(/citizenship/));
  it.each([
    'Must be a U.S. Citizen or National of the U.S., an alien lawfully admitted for permanent residence, or an alien authorized to work in the U.S. for this employer.',
    'US Citizenship is required for most positions.',
    'U.S. Citizenship Required: No',
    'Proof of U.S. Citizenship or appropriate employment authorization.',
    'U.S. citizen or otherwise authorized to work in the U.S.',
    'U.S. Citizen, U.S. Person, or Immigration Status Requirements: Must be authorized to work in the U.S.',
    'U.S. Citizens and those authorized to work in the US are encouraged to apply.',
    'To support our associates in their journey to become a U.S. citizen, Acme offers to advance fees.',
    'Some work may require U.S. citizenship.',
    'U.S. citizenship or permanent residency may be required depending on the program.',
    'Provide proof of U.S. citizenship or legal resident status by completing Federal Form I-9.',
    'U.S. Citizenship (if required for program access)',
    'U.S. citizenship may be required for certain project assignments.',
    'We are proud to be an Equal Opportunity Employer, deciding without regard to race, religion or U.S. citizenship.',
    'Please be aware many of our positions require the ability to obtain a security clearance. Security clearances may only be granted to U.S. citizens.',
    'Pay depends on factors such as experience, education, key skills and security clearances.',
  ])('anyone who may work here can apply: %s', (text) => expect(kinds(text)).toBe(''));
  const residents = (text: string) => findBlockers(classifyLines(text), { requiresSponsorship: false }).find((b) => b.kind === 'citizenship')?.residentsToo ?? false;
  it.each([
    'Must be a U.S. person.',
    'To conform to export regulations, you must be a US citizen or national, lawful permanent resident, or protected individual as defined by 8 U.S.C. 1324b(a)(3).',
    'Must be a U.S. citizen or Green Card holder.',
    'Applicants must be a U.S. citizen or one of:\n- Lawful permanent resident\n- Refugee under 8 U.S.C. 1157',
    'Employees must qualify as a US Person, which is a US Citizen or a Permanent Resident who does not work for a foreign company.',
    'Proof of U.S. citizenship or legal resident alien status.',
    'Must be a US Citizen or a Legal US Resident for a minimum of 3 years.',
  ])('a green card will do: %s', (text) => expect(residents(text)).toBe(true));
  it.each([
    'Must be a U.S. citizen.',
    'U.S. citizenship is required; green card holders are not eligible.',
    'Must be a U.S. person. U.S. citizenship is required for the clearance.',
    'US persons only (US citizens only)',
  ])('citizens only: %s', (text) => expect(residents(text)).toBe(false));
});

describe('a degree that stands in for experience, or experience that stands in for it', () => {
  const asked = (text: string) => findBlockers(classifyLines(`Requirements\n${text}`), { requiresSponsorship: false }).some((b) => b.kind === 'degree');
  it.each([
    '- If substituting degree for experience, a minimum of 1 year of experience in the field',
    "Bachelor's degree substitutes for required experience.",
    "- Each higher-level related degree, ie, bachelor's or master's, may substitute for two years of related experience.",
    "You can obtain a substitute teaching license with a bachelor's degree in any subject.",
    "- Bachelor's degree (direct industry experience can be substituted)",
    "- Bachelor's degree in a related field\n- Associate's degree with seven (7) years of clearly related experience may be considered",
    "- Bachelor's degree in civil engineering\n- Candidates who do not meet the Education requirement may be considered if they have more relevant work experience",
    "- Bachelor's degree in engineering\n- Relevant military, technical or operational experience may substitute for a formal engineering degree.",
  ])('not asked: %s', (text) => expect(asked(text)).toBe(false));
  it.each([
    "- Bachelor's degree required\n- A master's degree may be substituted for one year of experience",
    "- Bachelor's degree in accounting is required\nEducation, experience and tenure may be considered along with internal equity when job offers are extended",
    '- BA/BS degree in architecture or related field (additional education may substitute for experience)',
    "- Bachelor's degree in nursing required\n- Internship experience may be considered",
  ])('still asked: %s', (text) => expect(asked(text)).toBe(true));
});

describe('the word "degree" that is no degree', () => {
  const asked = (text: string) => findBlockers(classifyLines(`Requirements\n- ${text}`), { requiresSponsorship: false }).some((b) => b.kind === 'degree');
  it.each([
    'Must be able to speak English to the degree that allows for understanding and being understood by residents.',
    'Your success in this position depends on the degree to which you are able to lead a team.',
    'Actions and decisions impact operational and to some degree financial results.',
    'Help residents keep bodily functions to the highest degree practicable.',
    'High school diploma or equivalent degree',
    'Graduation from high school or receipt of equivalent degree (GED).',
    'Some of our roles require a degree or additional years of experience as a substitute.',
  ])('not asked: %s', (text) => expect(asked(text)).toBe(false));
  it.each(['Juris Doctor (JD) degree from an accredited law school', 'Progress to a graduate degree in biology required', 'A degree in accounting'])('asked: %s', (text) => expect(asked(text)).toBe(true));
});
