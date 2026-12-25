import { describe, expect, it } from 'vitest';
import { type Address, addressAnswer } from '../src/apply/address.ts';

/** Wordings from public application forms for testing jobs, with a made-up address. */
const home: Address = { street: '1 Main St', city: 'Austin', state: 'TX', postal_code: '78701', country: 'US' };
const type = (label: string, at = home) => {
  const a = addressAnswer({ label, type: 'text', required: true }, at);
  return a?.kind === 'text' ? a.value : null;
};
const pick = (label: string, options: string[], at = home) => {
  const a = addressAnswer({ label, type: 'select', required: true, options }, at);
  return a?.kind === 'option' ? a.value : null;
};

describe('the whole address in one box', () => {
  it('writes it out', () => {
    for (const q of [
      'What is your full mailing address?',
      'Complete current mailing address',
      'Full Address:',
      'Permanent Legal Address',
      'Please provide your current residential address.',
    ])
      expect(type(q), q).toBe('1 Main St, Austin, TX 78701');
  });
  it('writes half an address for nobody, and takes no other address for theirs', () => {
    expect(type('What is your full mailing address?', { ...home, street: undefined })).toBeNull();
    expect(type('What is your full mailing address?', { ...home, postal_code: undefined })).toBeNull();
    for (const q of [
      'What is your email address?',
      'Previous address',
      'Address Line 2',
      "What is your current employer's address?",
      'IP Address',
      'Website address',
      'What is the address of your school?',
    ])
      expect(type(q), q).toBeNull();
    expect(addressAnswer({ label: 'Full Address', type: 'text', required: true, combobox: true }, home)).toBeNull();
  });
});

describe('city, state and country', () => {
  it('types the part that is asked for', () => {
    expect(type('Please provide your City')).toBe('Austin');
    expect(type('City/Town')).toBe('Austin');
    expect(type('Current Address (City)?')).toBe('Austin');
    expect(type('What city and state are you currently located in?')).toBe('Austin, TX');
    expect(type('State / Province / Region')).toBe('Texas');
    for (const q of ['What city and state do you plan to work from?', 'What city were you born in?', 'State your reason for leaving', 'City of your last job'])
      expect(type(q), q).toBeNull();
  });
  it('picks the state however the list writes it', () => {
    expect(pick('Please select your State', ['Kansas', 'Arkansas', 'Texas'])).toBe('Texas');
    expect(pick('What state do you reside in?', ['AR - Arkansas', 'TX - Texas'])).toBe('TX - Texas');
    expect(pick('Please select your current state/province.', ['US-AR', 'US-TX'])).toBe('US-TX');
    expect(pick('What is your current legal state of residency?', ['Virginia', 'West Virginia'], { ...home, state: 'VA' })).toBe('Virginia');
    expect(pick('Which state do you permanently reside in?', ['Texas', 'Utah'])).toBe('Texas');
    expect(pick('What state do you live in?', ['Massachusetts', 'US Remote', 'Other'])).toBeNull();
    expect(pick('Which state would you move to?', ['Texas', 'Utah'])).toBeNull();
    expect(pick('Which state are you licensed in?', ['Texas', 'Utah'])).toBeNull();
  });
  it('says Yes to living in the United States, and only to that', () => {
    const yn = ['Yes', 'No'];
    expect(pick('This application is limited to individuals currently located in the United States. Are you currently located in the United States?', yn)).toBe(
      'Yes',
    );
    expect(pick('I currently reside in the United States.', yn)).toBe('Yes');
    expect(pick('Are you located in the United States?', yn, { ...home, country: 'Canada' })).toBeNull();
    expect(pick('Are you not located in the United States?', yn)).toBeNull();
    expect(pick('Are you located in the United States and willing to relocate?', yn)).toBeNull();
    expect(pick('Do you currently reside in the Bay Area?', yn)).toBeNull();
  });
});
