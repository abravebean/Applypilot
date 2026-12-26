import { expect, it } from 'vitest';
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
] as const)('%s, %s, %s: %s', (board, title, text, want) => expect(settleWorkplace(title, `Acme is hiring.\n${text}\nRequirements`, board)).toBe(want));
