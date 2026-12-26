import { describe, expect, it } from 'vitest';
import { openAcrossUS } from '../src/anywhere.ts';

const open = (text: string, title = 'Senior Software Engineer', places = ['Austin, TX']): boolean => openAcrossUS(title, `Acme builds maps.\n${text}\nBenefits follow.`, places);

// 370 remote jobs said "Remote · Eden Prairie, MN" though anyone in the US may do them: the board wants a town, and gets the head office's.
describe('remote, and the posting says anywhere in the US', () => {
  it.each([
    "You'll enjoy the flexibility to telecommute* from anywhere within the U.S. as you take on some tough challenges.",
    'This position is 100% remote work; can work from anywhere in the U.S. Visa sponsorship is not available.',
    'We visit the office twice a quarter and can therefore be situated anywhere in the USA.',
    '- Work arrangement: 100% remote within the United States.',
    'Location: Remote (U.S.)\nPay: $90,000',
    'Location: Remote - United States',
    'Candidates may be located anywhere in the continental US.',
    'This role can be fully remote in the US or hybrid in our Reno office.',
  ])('yes: %s', (text) => expect(open(text)).toBe(true));

  it.each([
    'You may work from anywhere in the US for up to 4 weeks a year.',
    'Work from (almost) anywhere in the US.',
    'This role is remote in the US, but you must live near an airport.',
    'This role is not open to people who live anywhere in the US.',
    'From home you keep trucks loaded anywhere in the country as a remote dispatcher.',
    'We are fully remote from the US East Coast.',
    'Location: Remote, USA (specific states listed below)',
    'Location: Remote - US (Raleigh, North Carolina)',
    'We serve customers anywhere in the United States.',
    'This role is remote in the US.\nCandidates in Austin come to the office on Mondays.',
    'Work from anywhere in the US.\nYou will cover our Texas accounts.',
    'We are a remote company.',
  ])('no: %s', (text) => expect(open(text)).toBe(false));

  it('work bound to a license, a sales area or the town in the title keeps its place', () => {
    const text = 'Work from anywhere in the United States.';
    expect(open(text, 'Psychiatric Nurse Practitioner')).toBe(false);
    expect(open(text, 'Telehealth FNP')).toBe(false);
    expect(open(text, 'Gynecologist - IMLC License')).toBe(false);
    expect(open(text, 'Account Executive (Remote, US, Ohio)')).toBe(false);
    expect(open(text, 'Regional Sales Director')).toBe(false);
    expect(open(text, 'Account Executive, Austin')).toBe(false);
    expect(open(text, 'Account Executive')).toBe(true);
  });
});
