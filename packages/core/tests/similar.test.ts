import { describe, expect, it } from 'vitest';
import type { FormField } from '../src/apply/questions.ts';
import { correctedAnswer, learnsCorrection, remember } from '../src/apply/remembered.ts';
import { likeness, rewordedAnswer, sameQuestion, suggestAnswers } from '../src/apply/similar.ts';

const YN = ['Yes', 'No'];
const field = (label: string, options: string[] | null = YN): FormField => ({ label, type: options ? 'select' : 'text', required: true, ...(options ? { options } : {}) });
const save = (...qa: Array<[string, string]>) => qa.reduce((s, [label, value], i) => remember(s, [{ label, value }], new Date(2026, 0, i + 1)), {});

describe('the same question in other words', () => {
  // Pairs as live forms ask them.
  it.each([
    ['How many years of experience do you have with SQL?', 'How many years of SQL experience do you have?'],
    ['Do you hold an active CPA license?', 'Do you currently hold an active CPA license?'],
    ['What is your preferred name?', 'Preferred Name (optional):'],
    ['What languages do you speak?', 'Please list the languages you speak'],
    ['Are you authorized to work in the U.S.?', 'Are you currently authorized to work in the United States of America?'],
    ['Willing to travel?', 'Are you willing to travel?'],
    ['Can you lift 50 lbs?', 'Are you able to lift 50 pounds?'],
  ])('%s = %s', (a, b) => {
    if (a.startsWith('Can you') ) return expect(likeness(a, b)).toBeGreaterThan(0.6); // close: suggested, not filled
    if (a.startsWith('What languages')) return expect(likeness(a, b)).toBeGreaterThan(0.6);
    expect(sameQuestion(a, b)).toBe(true);
  });

  it.each([
    ['Are you okay with nights?', 'Can you work evenings?'],
    ['Are you able to work weekends?', 'Are you willing to work weekends?'],
    ['Do you have 3 years of nursing experience?', 'Do you have 5 years of nursing experience?'],
    ['Do you have experience with Java?', 'Do you have experience with JavaScript?'],
    ['Can you work without supervision?', 'Can you work with supervision?'],
    ['Do you prefer days over nights?', 'Do you prefer nights over days?'],
    ['Do you own a car?', 'Do you own a truck?'],
    ['Do you have experience in sales?', 'How many years of experience do you have in sales?'],
    ['Have you worked in a warehouse?', 'Do you work in a warehouse?'],
    ['Do you smoke?', 'Do you not smoke?'],
    ['Preferred First Name', 'Legal First Name'],
  ])('is not: %s / %s', (a, b) => expect(sameQuestion(a, b)).toBe(false));

  it.each([
    ['Are you able to work nights?', 'Is there anything preventing you from working nights?'],
    ['Are you able to lift 50 pounds?', 'Do you have any restrictions on lifting 50 pounds?'],
    ['Would you work weekends?', 'Would you mind working weekends?'],
  ])('one answer is never offered for the other: %s / %s', (a, b) => {
    expect(likeness(a, b)).toBe(0);
    expect(suggestAnswers(field(b), save([a, 'Yes']))).toEqual([]);
  });

  it('fills a reworded question, only with an option it offers, and not when two answers disagree', () => {
    const saved = save(['How many years of SQL experience do you have?', '4'], ['Do you hold an active CPA license?', 'No']);
    expect(rewordedAnswer(field('How many years of experience do you have with SQL?', null), saved)).toEqual({ value: '4', from: 'How many years of SQL experience do you have?' });
    expect(rewordedAnswer(field('Do you currently hold an active CPA license?'), saved)?.value).toBe('No');
    expect(rewordedAnswer(field('Do you currently hold an active CPA license?', ['Active', 'Expired']), saved)).toBeNull();
    const split = save(['Do you hold a CPA license?', 'No'], ['Do you currently hold a CPA license?', 'Yes']);
    expect(rewordedAnswer(field('Do you currently hold the CPA license?'), split)).toBeNull();
    expect(suggestAnswers(field('Do you currently hold the CPA license?'), split).map((c) => c.value)).toEqual(['Yes', 'No']);
  });
});

describe('answers to pick from', () => {
  it('offers the answer to a close question, with that question', () => {
    const saved = save(['Are you OK with nights?', 'Yes']);
    expect(rewordedAnswer(field('Can you work evenings?'), saved)).toBeNull();
    expect(suggestAnswers(field('Can you work evenings?'), saved)).toEqual([{ value: 'Yes', why: 'Your answer to “Are you OK with nights?”' }]);
    // The same question whose list says it with more words.
    expect(suggestAnswers(field('Are you OK with nights?', ['Yes, any night', 'No']), saved)).toEqual([{ value: 'Yes, any night', why: 'Your answer to “Are you OK with nights?”' }]);
    expect(suggestAnswers(field('Are you OK with nights?', ['Yes, some', 'Yes, all', 'No']), saved)).toEqual([]);
  });

  it.each([
    ['Do you speak Mandarin fluently?', 'Do you speak German fluently?'],
    ['Do you hold an active CPA license?', 'Do you currently hold an active AWS certification?'],
    ['Were you previously employed by Acme?', 'Were you previously employed with Northwind?'],
    ['Do you have the legal right to work in the UK?', 'Do you have the right to work in Singapore?'],
    ['Are you authorized to work in the United States without sponsorship?', 'Do you need sponsorship to work in the United States?'],
    ['Do you speak Spanish?', 'How well do you speak Spanish?'],
    ['LinkedIn profile URL', 'GitHub profile URL'],
    ['Preferred First Name', 'Legal First Name'],
  ])('does not offer the answer to %s for %s', (a, b) => expect(suggestAnswers(field(b), save([a, 'Yes']))).toEqual([]));

  it('offers Yes for a skill on the resume, and nothing it can’t back up', () => {
    const skills = ['Excel', 'R'];
    expect(suggestAnswers(field('Do you have experience with Excel?'), {}, skills)).toEqual([{ value: 'Yes', why: '“Excel” is on your resume' }]);
    for (const q of ['Do you have 5 years of experience with Excel?', 'Do you have experience with Excel and SAP?', 'Do you have experience with Word?', 'Do you own Excel?', 'Have you used R?'])
      expect(suggestAnswers(field(q), {}, skills), q).toEqual([]);
  });

  it('never for private questions', () => {
    expect(suggestAnswers(field('Do you have a disability?'), { x: { label: 'Do you have any disability?', value: 'No', at: '' } })).toEqual([]);
  });
});

it('learns corrections of answers, not of who they are or what one job pays', () => {
  for (const k of ['first_name', 'email', 'location', 'salary', 'eeo_gender', 'start_date']) expect(learnsCorrection(k), k).toBe(false);
  for (const k of ['drivers_license', 'sponsorship', 'travel', 'years_experience']) expect(learnsCorrection(k), k).toBe(true);
});

it('a correction beats setup until setup changes', () => {
  const q = field('Do you have a driver’s license?');
  const saved = remember({}, [{ label: q.label, value: 'No', instead: 'Yes' }]);
  expect(correctedAnswer(q, 'Yes', saved)).toMatchObject({ value: 'No' });
  expect(correctedAnswer(q, 'No', saved)).toBeNull();
  expect(correctedAnswer(q, 'Yes', remember({}, [{ label: q.label, value: 'No' }]))).toBeNull();
});
