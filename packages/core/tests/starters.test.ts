import { describe, expect, it } from 'vitest';
import { countsPast, pastOf, takesNewGraduates, wantsChangers, wantsGraduates, youngestAge } from '../src/discovery/starters.ts';

describe('the youngest age a posting hires', () => {
  it.each([
    ['- Must be at least 16 years of age.', 16],
    ['Minimum age 16.', 16],
    ['- 16+ years old', 16],
    ['Must be at least fifteen (15) years old', 15],
    ['Must be 17 to apply.', 17],
    ['Age 17 with work permit', 17],
    ['Must be 16 years of age or older (18 years of age to operate certain equipment).', 16],
    ['Must be 16 or older.\nMust be 21 years of age for any position that serves alcohol.', 16],
  ])('%s', (text, age) => expect(youngestAge(text)?.age).toBe(age));
  it.each([
    'Must be at least 18 years of age.',
    'Must be at least 16 years old.\nHigh school diploma; minimum age 18',
    'You will teach children 14 years and older.',
    'Serves clients at least 16 years old.',
    '16+ years of experience in sales',
    'We have been family owned for 15 years or more.',
    'Pay: $16 and up',
    'TB test dated/issued at the age of 16 or older.',
  ])('says nothing: %s', (text) => expect(youngestAge(text)).toBeNull());
  it('quotes the posting', () => expect(youngestAge('Be kind.\n• Must be 16 or older')?.said).toBe('Must be 16 or older'));
});

describe('new graduates', () => {
  it.each([
    ['Physical Therapist', 'New grads are welcome to apply!'],
    ['Mechanical Engineer (New Grad)', ''],
    ['Analyst', 'This is an early-career role for a curious person.'],
  ])('%s: %s', (title, text) => expect(wantsGraduates(title, text)).not.toBeNull());
  it.each([
    ['Registered Nurse', 'New grads are not eligible for this position.'],
    ['Early Career Recruiter', 'Hire new grads.'],
    ['Nurse Educator', 'You will mentor new graduates and are encouraged to share ideas.'],
    ['Police Officer', 'For RN positions are you willing to accept New RN graduates?: N/A'],
  ])('not %s: %s', (title, text) => expect(wantsGraduates(title, text)).toBeNull());
});

describe('a job someone just out of school may take', () => {
  it.each([
    ['Physical Therapist', '- New graduates and experienced therapists are both welcome'],
    ['Progressive Care Nurse', '• Progressive care experience is preferred but new graduates are welcome'],
    ['Physician Assistant - Primary Care', 'New graduates are also welcome to apply.'],
    ['Hospitalist Nurse Practitioner', 'New graduates welcome to apply.'],
    ['Speech-Language Pathologist', 'New Grads welcome to apply!'],
    ['Occupational Therapist', 'Whether you are a seasoned clinician or a new graduate, you will find your niche with us.'],
  ])('%s: %s', (title, text) => expect(takesNewGraduates(title, text)).toBe(true));
  it.each([
    ['Occupational Therapist', '- New graduate mentoring & onboarding'],
    ['Assistant Branch Manager', "- America's Best Employers for New Grads"],
    // "Early in their career" can mean five years.
    ['Data Analyst', 'This is an early-career role for a curious person.'],
    ['Registered Nurse', 'New grads are not eligible for this position.'],
    ['Neonatal Nurse Practitioner', 'Seeking candidates with 2+ years of NICU experience (no new grads at this time)'],
    // Their first job comes after years of training.
    ['Cardiologist - Interventional', 'Both experienced cardiologists and fresh graduates are welcome.'],
    ['Associate Veterinarian', 'New grads and experienced DVMs are both welcome.'],
    ['Extruder Operator', 'Whether you are an undergraduate student exploring possibilities, or a recent graduate, you will find your chance here.'],
  ])('not %s: %s', (title, text) => expect(takesNewGraduates(title, text)).toBe(false));
});

it("the age of someone the job looks after is not the worker's", () => {
  expect(youngestAge('Handles cases where the victims are 14 years or older.')).toBeNull();
  expect(youngestAge('Monitor progress, including a transition plan (for students aged 14 and older).')).toBeNull();
  expect(youngestAge('Must be at least 14 years old')?.age).toBe(14);
});

describe('career changers', () => {
  it('are welcomed in so many words', () => {
    expect(wantsChangers('Recent graduates and career changers are welcome.')).not.toBeNull();
    expect(wantsChangers('We help learners change careers and are open to all.')).toBeNull();
  });
  const past = (title: string, field: string, text: string) => [...countsPast({ title, field }, text).keys()];
  it('past work counts when a line names several kinds of it', () => {
    expect(past('Insurance Agent Trainee', 'finance', 'Experience in sales, banking, hospitality or retail is welcome.')).toEqual(['retail', 'food', 'sales']);
    expect(past('Security Officer', 'security', 'Prior security, law enforcement, or military experience.')).toEqual(['military']);
  });
  it('not for the same work, a license, a market sold to or a background check', () => {
    expect(past('Line Cook', 'hospitality', 'Restaurant or retail experience preferred.')).toEqual(['retail']);
    expect(past('Registered Nurse', 'healthcare', 'Experience in retail or hospitality is a plus.')).toEqual([]);
    expect(past('Account Executive', 'other', 'Experience selling to restaurants, retail and hotels.')).toEqual([]);
    expect(past('Driver', 'operations', 'Background check, retail or warehouse sites.')).toEqual([]);
    expect(past('Security Specialist', 'security', 'Offers are based on factors such as experience, education, training and teaching.')).toEqual([]);
    expect(past('Gas Station Associate', 'support', 'You shape the shopping experience for a retail, hotel or food service guest.')).toEqual([]);
    expect(past('Teller', 'finance', 'Two years of retail experience.')).toEqual([]);
    // What the company builds or who runs it, and jobs nobody starts over in.
    expect(past('Spin Instructor', 'hospitality', 'Clubs in Texas, led by a veteran management team with fitness experience.')).toEqual([]);
    expect(past('Estimator', 'trades', 'Experience with retail construction, restaurant construction or renovations.')).toEqual([]);
    expect(past('Events Manager', 'marketing', 'Experience with events, from trade show logistics to coordinating sales team meetings.')).not.toContain('warehouse');
    expect(past('Marketing Director', 'marketing', 'Experience in automotive, retail, hospitality or banking.')).toEqual([]);
  });
  it('reads past work from a title', () => {
    expect(pastOf('Cashier')).toBe('retail');
    expect(pastOf('Line Cook')).toBe('food');
    expect(pastOf('Astronaut')).toBeNull();
  });
});
