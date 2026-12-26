import { describe, expect, it } from 'vitest';
import { visaSponsorship } from '../src/ranking/blockers.ts';

describe('visa sponsorship, refused or offered in other words', () => {
  it.each([
    'At this time, we are unable to offer employment for individuals located outside of the United States and/or those who require sponsorship for employment visa status.',
    'Unfortunately, we cannot consider applicants on temporary work visas (such as H-1B, TN, O-1, etc.) for this role.',
    'Applicants and employees will not be sponsored for work authorization, including but not limited to H-1B, OPT, CPT.',
    'Please note that sponsorship of new applicants for employment authorization, or any other immigration-related support, is not available for this position at this time.',
    'We do not hire candidates who need a visa.',
    'Applicants who need visa sponsorship now or later need not apply.',
    'The company will not support visa transfers.',
    "Employment visa sponsorship isn't something we can offer.",
    'Visa candidates cannot be considered.',
    'Not eligible for H-1B.',
  ])('no: %s', (text) => expect(visaSponsorship(text)).toBe('no'));
  it.each(['H-1B transfers welcome.', 'We support visa transfers.', 'We sponsor visas for the right person.'])('yes: %s', (text) => expect(visaSponsorship(text)).toBe('yes'));
  it.each([
    'Employees will not be sponsored for industry conferences.',
    'Whether or not you require sponsorship, please say so on the form.',
    'The study sponsor is not available for questions.',
    'Experience with VISA and SCPI instrument control. The lab cannot support older VISA drivers.',
    'We may sponsor visas depending on the role.',
  ])('says nothing: %s', (text) => expect(visaSponsorship(text)).toBeNull());
});
