import { describe, expect, it } from 'vitest';
import type { FormField } from '../src/apply/questions.ts';
import { canRemember, forget, keepable, MAX_REMEMBERED, remember, rememberedAnswer, tooPrivate } from '../src/apply/remembered.ts';

const field = (label: string, over: Partial<FormField> = {}): FormField => ({ label, type: 'text', required: true, ...over });
const saved = remember({}, [{ label: 'Do you own a car? *', value: 'Yes' }, { label: 'Typing speed (words per minute)', value: '80' }], new Date('2026-12-23'));

describe('remembered answers', () => {
  it('answers the same question, whatever its star or case', () => {
    expect(rememberedAnswer(field('Do you own a car?', { type: 'radio', options: ['Yes', 'No'] }), saved)).toEqual({ kind: 'option', value: 'Yes', key: 'remembered' });
    expect(rememberedAnswer(field('TYPING SPEED (words per minute)*', { type: 'number' }), saved)).toEqual({ kind: 'text', value: '80', key: 'remembered' });
  });

  it('leaves another wording, or a list without that option, to the person', () => {
    expect(rememberedAnswer(field('Do you own a car or a truck?'), saved)).toBeNull();
    expect(rememberedAnswer(field('Do you own a car?', { type: 'select', options: ['Yes, a car', 'No'] }), saved)).toBeNull();
    expect(rememberedAnswer(field('Do you own a car?', { type: 'number' }), saved)).toBeNull();
    expect(rememberedAnswer(field('constructor'), saved)).toBeNull();
  });

  it('keeps nothing that depends on the company, is private, or is a promise', () => {
    for (const q of ['Why do you want to work here?', 'Have you worked for our company before?', 'When can you begin working?', 'Desired salary in dollars', 'What is your gender identity?', 'Have you been convicted of a crime?', 'Date of birth', 'I certify this is true', 'Electronic signature', 'Who referred you?']) {
      expect(canRemember(field(q)), q).toBe(false);
    }
    expect(canRemember(field('Do you own a car?', { type: 'checkbox' }))).toBe(false);
    expect(remember({}, [{ label: 'Do you own a car?', value: ' ' }, { label: 'Do you own a car?', value: 'x'.repeat(1501) }])).toEqual({});
  });

  it('keeps written answers, but none written for one employer, and no follow-up that needs its question', () => {
    const q = 'Describe your experience with Excel';
    expect(rememberedAnswer(field(q, { type: 'textarea' }), remember({}, [{ label: q, value: 'Budgets and pivot tables.' }]))).toMatchObject({ kind: 'text', value: 'Budgets and pivot tables.' });
    expect(keepable(q, 'I would use it for your team')).toBe(false);
    expect(keepable(q, 'I used it at Acme Foods', 'Acme Foods')).toBe(false);
    expect(keepable('Do you eat at Acme Foods?', 'Yes', 'Acme Foods')).toBe(false);
    expect(keepable(q, 'I am an acmeist', 'Acme')).toBe(true);
    for (const f of ['If yes, please explain', 'Please specify', 'Cover letter', 'Additional information', 'Job title', 'Emergency contact name', 'Do you have children?', 'Driver’s license number', 'National ID number']) expect(canRemember(field(f)), f).toBe(false);
  });

  it('keeps no value that is private, whatever the question', () => {
    for (const v of ['123-45-6789', '4111 1111 1111 1111', 'I prefer not to say', 'Decline to self-identify']) expect(keepable('Please answer this one thing', v), v).toBe(false);
    for (const v of ['555-010-0100', 'Yes', '12 years']) expect(keepable('A plain question', v), v).toBe(true);
  });

  it('keeps nothing about pay, health, the law, money, family, faith or an ID, however the form words it', () => {
    const never = [
      'Desired hourly wage', 'Expected wage', 'Desired earnings', 'What is your current income?', 'Hourly requirement',
      'How old are you?', 'Where were you born?', 'Last 4 digits of your Social', 'Mother’s maiden name', 'Alien registration number', 'Please enter your EIN', 'Employee ID',
      'Have you ever had a DUI?', 'Have you ever been charged with a misdemeanor?', 'Have you ever pled guilty or no contest to an offense?', 'Are you currently on probation or parole?', 'Have you ever been incarcerated?', 'Are you able to pass a background check?',
      'Have you ever filed for bankruptcy?', 'Credit score', 'Do you receive public assistance?', 'Have you ever received unemployment benefits?',
      'Do you use tobacco products?', 'Do you smoke?', 'Have you been diagnosed with any condition?', 'Do you have any physical limitations?', 'Do you have any restrictions that would prevent you from lifting?', 'Have you ever been in rehab?', 'Have you ever tested positive for COVID?', 'Workers comp claim history', 'Height and weight',
      'Are you married?', 'Number of dependents', 'Do you have kids?', 'Are you a parent?',
      'What church do you attend?', 'Political affiliation', 'Are you a registered voter?', 'Tribal affiliation', 'Are you a member of a tribe?', 'Native language', 'Have you served in the armed forces?', 'Union member?',
    ];
    for (const q of never) expect(canRemember(field(q)), q).toBe(false);
    // Ordinary questions about the work are still kept.
    for (const q of ['Do you own a car?', 'Can you lift 50 lbs?', 'Do you have reliable transportation?', 'Do you have React Native experience?', 'Are you a licensed social worker?', 'Typing speed (words per minute)', 'Have you ever worked in a warehouse?']) {
      expect(canRemember(field(q)), q).toBe(true);
    }
  });

  it('knows a private number by its sign or short form, and other private facts', () => {
    const never = [
      'Driver’s License #', 'Drivers License # *', 'License #:', 'Drivers Lic #', 'DL #', 'Account #', 'Green card #', 'S.S.N.', 'Please enter your A-Number', 'What is your I-94 number?', 'Work permit number', 'Driver license state',
      'National Insurance Number', 'Security question', 'Your security answer', 'What is your blood type?', 'Do you have HIV or AIDS?', 'Are you deaf or blind?', 'Do you identify as queer?', 'Are you gay?', 'Black or African American', 'Are you a protected vet?',
    ];
    for (const q of never) expect(tooPrivate(q, 'x'), q).toBe(true);
    for (const q of ['Do you have a valid driver’s license?', 'Do you hold an RN license?', 'Do you have experience with C#?', 'Which state is your RN license in?', 'Do you have a security clearance?', 'Can you give a number of years with Excel?', 'Do you have public hearings experience?']) {
      expect(keepable(q, 'x'), q).toBe(true);
    }
  });

  it('drops an answer kept before a rule called it private', () => {
    const old = { 'driver s license #': { label: 'Driver’s License #', value: 'X000', at: '2026-12-20T00:00:00.000Z' } };
    expect(Object.keys(remember({ ...saved, ...old }, []))).toEqual(Object.keys(saved));
  });

  it('knows "the US" is a country and "County" a question, and still leaves "us" and "here" out', () => {
    for (const q of ['Can you travel within the US?', 'Have you lived outside the US?', 'County *']) expect(keepable(q, 'x'), q).toBe(true);
    for (const q of ['Why us?', 'What do you know about us?', 'CAN YOU TELL US MORE?', 'City', 'Name']) expect(keepable(q, 'x'), q).toBe(false);
  });

  it('forgets one answer', () => {
    expect(Object.keys(forget(saved, 'do you own a car'))).toEqual(['typing speed words per minute']);
  });

  it('a new answer replaces the old one, and the list stays within its limit', () => {
    expect(Object.values(remember(saved, [{ label: 'do you own a car', value: 'No' }])).map((r) => r.value)).toEqual(['No', '80']);
    const many = Array.from({ length: MAX_REMEMBERED + 5 }, (_, i) => ({ label: `Question number ${i}`, value: 'x' }));
    expect(Object.keys(remember(saved, many))).toHaveLength(MAX_REMEMBERED);
  });
});

it('keeps an answer about work permission only when the question names the country', () => {
  const can = (label: string) => canRemember({ label, type: 'radio', required: true, options: ['Yes', 'No'] });
  expect(can('Are you legally authorized to work in Canada?')).toBe(true);
  expect(can('Are you legally authorized to work?')).toBe(false);
  expect(can('Do you require visa sponsorship?')).toBe(false);
});
