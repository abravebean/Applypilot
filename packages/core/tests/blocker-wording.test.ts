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
});
