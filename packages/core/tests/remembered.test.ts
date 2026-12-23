import { describe, expect, it } from 'vitest';
import type { FormField } from '../src/apply/questions.ts';
import { canRemember, MAX_REMEMBERED, remember, rememberedAnswer } from '../src/apply/remembered.ts';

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
    expect(canRemember(field('Tell your story', { type: 'textarea' }))).toBe(false);
    expect(canRemember(field('Do you own a car?', { type: 'checkbox' }))).toBe(false);
    expect(remember({}, [{ label: 'Do you own a car?', value: ' ' }, { label: 'Do you own a car?', value: 'x'.repeat(201) }])).toEqual({});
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
