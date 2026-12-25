import { describe, expect, it } from 'vitest';
import { findBlockers, requiredDegree } from '../src/ranking/blockers.ts';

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
