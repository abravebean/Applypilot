import { describe, expect, it } from 'vitest';
import { noClearanceAnswer } from '../src/apply/clearance.ts';

/** Wordings from public application forms for testing jobs. */
const LEVELS = ['None', 'Public Trust', 'Secret', 'Top Secret', 'TS/SCI'];
const ask = (label: string, options = LEVELS, active: boolean | undefined = false, type: 'select' | 'text' = 'select') => {
  const a = noClearanceAnswer({ label, type, required: true, options }, active);
  return a?.kind === 'option' ? a.value : null;
};

describe('a list of clearance levels', () => {
  it('says none for someone who holds none', () => {
    for (const q of [
      'What level of security clearance do you currently hold?',
      'What is your current level of security clearance?',
      'Do you hold a security clearance?',
      'Active Security Clearance:',
      'Clearance',
    ])
      expect(ask(q), q).toBe('None');
    expect(ask('Security Clearance Type', ['No Clearance', 'Public Trust', 'Secret', 'TS/SCI'])).toBe('No Clearance');
    expect(
      ask('Do you currently hold an active DoD security clearance? If yes, please specify the clearance level.', [
        'I do not currently hold an active U.S. DoD security clearance',
        'Secret',
        'Top Secret',
      ]),
    ).toBe('I do not currently hold an active U.S. DoD security clearance');
  });

  it('leaves the rest to the person', () => {
    expect(ask('What level of security clearance do you currently hold?', LEVELS, true)).toBeNull();
    expect(
      noClearanceAnswer({ label: 'What level of security clearance do you hold?', type: 'select', required: true, options: LEVELS }, undefined),
    ).toBeNull();
    for (const q of [
      'Have you held a security clearance within the past 2 years? If so, what was the highest level obtained?',
      'What is the highest clearance you have ever held?',
      'Do you possess an active security clearance or completed background investigation?',
      'What level of clearance are you eligible for?',
      'What level of clearance would you be able to obtain?',
      'What clearance does your spouse need to be aware of?',
    ])
      expect(ask(q), q).toBeNull();
    expect(ask('What is your current clearance level?', ['Secret', 'Top Secret', 'TS/SCI'])).toBeNull(); // no choice says none
    expect(ask('Active Security Clearance(s)', ['Secret', 'Top Secret', 'Expired Clearance', 'Not Applicable'])).toBeNull();
    expect(ask('What level of security clearance do you hold?', ['None', 'Other'])).toBeNull();
  });
});
