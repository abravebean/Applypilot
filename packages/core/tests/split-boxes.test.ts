/** A phone number or a start date asked for in three boxes side by side. */
import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { canRemember } from '../src/apply/remembered.ts';
import { markSplit } from '../src/apply/split-boxes.ts';

const ctx = (weeks: number | undefined, phone = '+1 (555) 010-0199') =>
  ({ config: { profile: { contact: { phone } }, answers: { availability: { notice_period_weeks: weeks } } }, now: new Date(2026, 11, 26) }) as unknown as AnswerContext;
const box = (label: string, section: string, more: Partial<FormField> = {}): FormField => ({ label, type: 'text', required: true, section, ...more });
const phone = (section: string, labels = ['Area code', 'Prefix', 'Line number']) => labels.map((l, i) => box(l, section, { maxLength: i === 2 ? 4 : 3 }));
const date = (section: string) => ['Month', 'Day', 'Year'].map((l) => box(l, section));
const said = (fields: FormField[], c: AnswerContext) => markSplit(fields).map((f) => (f.splitPart ? answerField(f, c) : null)).map((a) => (a && 'value' in a ? a.value : (a?.kind ?? null)));

describe('one answer in three boxes', () => {
  it('splits a ten-digit phone number, and leaves any other to the person', () => {
    expect(said(phone('Phone'), ctx(2))).toEqual(['555', '010', '0199']);
    expect(said(phone('', ['Phone', '', '']), ctx(2))).toEqual(['555', '010', '0199']);
    expect(said(phone('Phone'), ctx(2, '+44 20 7946 0958'))).toEqual(['unknown', 'unknown', 'unknown']);
  });
  it('gives the first day they could start, typed or picked, only with their notice on file', () => {
    // Dec 26 is a Saturday, and so is the day two weeks on: the Monday after.
    expect(said(date('Earliest start date'), ctx(2))).toEqual(['01', '11', '2027']);
    const lists = date('When can you start?').map((f, i) => ({ ...f, type: 'select' as const, options: [['Jan', 'Feb', 'Mar'], ['10', '11', '12'], ['2026', '2027']][i]! }));
    expect(said(lists, ctx(2))).toEqual(['Jan', '11', '2027']);
    expect(said(date('Earliest start date'), ctx(undefined))).toEqual(['unknown', 'unknown', 'unknown']);
  });
  it('not a past job’s date, a birthday, a reference’s phone, or two boxes of three', () => {
    for (const s of ['Start date', 'Start date of your last job', 'What was your previous start date?', 'Date of birth', 'When did you start school?', '']) expect(said(date(s), ctx(2)), s).toEqual([null, null, null]);
    expect(said(phone('Reference’s phone'), ctx(2))).toEqual([null, null, null]);
    expect(said(phone('Social security number', ['First three', 'Middle', 'Last four']), ctx(2))).toEqual([null, null, null]);
    expect(said(date('Earliest start date').slice(0, 2), ctx(2))).toEqual([null, null]);
  });
  it('says what each box is for, and a part is never kept for another form', () => {
    const [m] = markSplit(date('Earliest start date'));
    expect(m!.label).toBe('Earliest start date: Month');
    expect(canRemember(m!)).toBe(false);
  });
});
