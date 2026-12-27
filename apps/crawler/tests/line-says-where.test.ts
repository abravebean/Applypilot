import { describe, expect, it } from 'vitest';
import { settleWorkplace } from '../src/classify.ts';

// A posting's own "Location:" line against what its board says. Found by scripts/said-and-shown.ts.
it.each([
  ['onsite', 'Director, Solution Engineering', 'Location: United States (Remote)', 'remote'],
  ['onsite', 'Strategy Director', 'Location: US - Remote', 'remote'],
  ['onsite', 'Customer Success Specialist', 'Location: Based in Phoenix, AZ (Remote)', 'remote'],
  ['onsite', 'Account Executive', 'Location: Denver (Remote)', 'remote'],
  ['onsite', 'Analyst', 'Location: Houston, TX or Remote', 'onsite'],
  ['onsite', 'Analyst', 'Location: This is not a remote position.', 'onsite'],
  ['onsite', 'Analyst', 'Location: Remote\nWork type: Onsite', 'onsite'],
  ['onsite', 'Foreman', 'Location: Remote', 'onsite'],
  ['onsite', 'Events Director', 'Location: Pasadena, CA. Hybrid (in-office and remote); regular travel', 'hybrid'],
  ['onsite', 'Program Manager', 'Location: Washington, DC (Hybrid 3 days onsite/2 remote)', 'hybrid'],
  ['onsite', 'Director of Workforce Development', 'Location: Irving, TX / Hybrid', 'hybrid'],
  ['onsite', 'Head of Finance', 'Location: San Francisco, CA (Onsite/Hybrid)', 'onsite'],
  ['hybrid', 'Software Engineer', 'Location: Onsite, Sunnyvale, California (5 days a week in the office)', 'onsite'],
  ['hybrid', 'Marketing Coordinator', 'Location: Marion, Iowa (In-Person)', 'onsite'],
  ['hybrid', 'Marketing Coordinator', 'Location: Marion, Iowa (In-Person)\nWe have a hybrid schedule.', 'hybrid'],
  ['hybrid', 'Account Executive', 'Location: Red Bank, NJ (in office four days per week)', 'hybrid'],
  ['hybrid', 'Safety Associate', 'Location: This role will be 100% onsite in Temple, TX\nA hybrid team.', 'onsite'],
  ['hybrid', 'Partnerships Manager', 'Location: Austin, Texas, 5 days in-office required; travel up to 30%\nWe are hybrid.', 'onsite'],
  ['remote', 'Program Director', 'Location: Salt Lake City, Utah (on-site)\nThis is a remote role.', 'onsite'],
  ['remote', 'Executive Assistant', 'Location: San Francisco, CA (in office 3 days a week)\nThis is a remote role.', 'hybrid'],
  ['remote', 'Program Director', 'Location: Salt Lake City, Utah (on-site) or remote\nThis is a remote role.', 'remote'],
] as const)('%s, %s, %s: %s', (board, title, text, want) => expect(settleWorkplace(title, `Acme is hiring.\n${text}\nRequirements`, board)).toBe(want));

describe('the title as the posting repeats it at its top', () => {
  it.each([
    ['onsite', 'Licensed Clinician LCSW · LMFT (Ontario Area)', 'Licensed Clinician – Hybrid, Mostly Telehealth (Ontario Area)\nPay that respects your license', 'hybrid'],
    ['onsite', 'Financial Analyst', 'Shift: Standard 8\nFinancial Analyst - Remote (United States)\nBuild your future here.', 'remote'],
    ['remote', 'Account Executive', 'A new day.\nAccount Executive, SMB Team | Downtown Austin, TX (Hybrid)', 'hybrid'],
    ['onsite', 'Physical Therapist', 'Physical Therapist (Ortho + Pelvic Hybrid) – Santa Monica, CA\n100% Onsite', 'onsite'],
    ['onsite', 'Sales & Finance Manager', 'Sales & Finance Manager (Hybrid)\nFull-time · On-site', 'onsite'],
    ['onsite', 'Financial Analyst', 'We hire for a remote analyst too.\nFinancial Analyst', 'onsite'],
  ] as const)('%s, %s: %s', (board, title, text, want) => expect(settleWorkplace(title, text, board)).toBe(want));
});

describe('more ways a line says where', () => {
  it.each([
    ['onsite', 'Location: Primarily Remote. Candidates must be based in San Diego, CA.', 'remote'],
    ['onsite', 'Job Location Type: Remote w/extensive travel', 'remote'],
    ['onsite', 'Location Type: Remote - Must Reside in the United States', 'remote'],
    ['onsite', 'Work Location Type: Remote', 'remote'],
    ['onsite', 'Location: US-MI-REMOTE', 'remote'],
    ['onsite', 'Location: Austin, San Jose, New York, Chicago (Remote)', 'remote'],
    ['onsite', 'Location: Leesburg, VA (Remote; travel required as needed)', 'remote'],
    ['hybrid', 'Location: Remote with travel as needed', 'remote'],
    ['onsite', 'Location: This role is based onsite in Louisville, CO, with the option to work a few days a week remotely.', 'hybrid'],
    ['onsite', 'Schedule: 24 hours/week (3 days in-person, with the option to work 1 of those days remotely)', 'hybrid'],
    ['onsite', 'Position Type: 1 week remote 1 week onsite rotation', 'hybrid'],
    ['onsite', 'Work Schedule: 50% Remote / 50% Onsite', 'hybrid'],
    ['onsite', 'Work Schedule: Monday - Friday, 9 am-5 pm. Hybrid - Onsite 3 days & Remote 2 days per week.', 'hybrid'],
    ['onsite', 'Location: Oakland / Hybrid', 'hybrid'],
    ['remote', 'Location: Charlotte Metro Area (Fort Mill, SC) | Hybrid\nMany of our teams work remotely.', 'hybrid'],
    ['remote', 'Location: Phoenix, AZ (onsite at client site)', 'onsite'],
    // Offers, other kinds of hybrid, and places far from anything: as the board says.
    ['onsite', 'Location: Houston, TX or Remote', 'onsite'],
    ['onsite', 'Location: Austin, TX headquarters, but US remote is considered.', 'onsite'],
    ['onsite', 'Location: San Diego, CA (no capabilities for remote or hybrid)', 'onsite'],
    ['onsite', 'Location: Onsite / Hybrid', 'onsite'],
    ['onsite', 'Location: Primarily remote sites in northern Alaska', 'onsite'],
    ['onsite', 'Work Environment: Hybrid environment of office and in field for site visits.', 'onsite'],
    ['onsite', 'Schedule: FT Hybrid 3:00 pm -11:30 pm shifts; 11:30 pm -7:00 am including weekends', 'onsite'],
    ['remote', 'Location: Austin, TX (Hybrid)\nThis is a fully remote position.', 'remote'],
  ] as const)('%s, %s: %s', (board, text, want) => expect(settleWorkplace('Analyst', `Acme is hiring.\n${text}\nRequirements`, board)).toBe(want));
});
