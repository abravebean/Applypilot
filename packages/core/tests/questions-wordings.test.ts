import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

/** Common wordings of questions the person already answered in setup, and near ones that ask something else. */
const answers = {
  work_authorization: { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: false },
  availability: { start_date_answer: '3 weeks after an offer', notice_period_weeks: 3 },
  legal: { over_18: true, previously_applied_to_company: false },
  how_did_you_hear: { default: 'Company website' },
  education: { degree: "Bachelor's" },
};
const contextFor = (country: string, state = 'TX') =>
  ({
    config: {
      profile: { contact: { phone: '(555) 010-0100' }, current_location: { city: 'Austin', state, country } },
      answers,
      targets: { role_family: 'qa' },
    },
    resumePath: 'r.pdf',
    source: 'greenhouse',
  }) as unknown as AnswerContext;
const US = contextFor('US');
const value = (label: string, field: Partial<FormField> = {}, ctx = US) => {
  const a = answerField({ label, type: field.options ? 'select' : 'text', required: true, ...field }, ctx);
  return 'value' in a ? a.value : a.kind;
};
const yesNo = { options: ['Yes', 'No'] };

describe('common wordings', () => {
  it('state of residence, as a drop-down or a box', () => {
    expect(value('State', { options: ['California', 'Texas'] })).toBe('Texas');
    expect(value('State', { options: ['CA', 'TX'] })).toBe('TX');
    expect(value('State/Province', { options: ['CA - California', 'TX - Texas'] })).toBe('TX - Texas');
    expect(value('What state do you currently reside in?')).toBe('Texas');
    expect(value('State', {}, contextFor('US', 'VA'))).toBe('Virginia');
    expect(value('State', { options: ['Virginia', 'West Virginia'] }, contextFor('US', 'WV'))).toBe('West Virginia');
    expect(value('State', { options: ['Ontario', 'Quebec'] })).toBe('unknown');
    expect(value('State', {}, contextFor('CA', 'ON'))).toBe('unknown');
    expect(value('Which state would you like to work in?')).toBe('unknown');
    expect(value('State your reason for applying')).toBe('unknown');
  });

  it('a plain City box gets the city; a type-to-search one keeps the state', () => {
    expect(value('City')).toBe('Austin');
    expect(value('City', { type: 'select', combobox: true, options: [] })).toBe('Austin, TX');
    expect(value('City, State')).toBe('Austin, TX');
    expect(value('Location (City)')).toBe('Austin, TX');
  });

  it('living in the US, only when that is the whole question', () => {
    expect(value('Are you currently located in the United States?', yesNo)).toBe('Yes');
    expect(value('Do you reside in the U.S.?', yesNo)).toBe('Yes');
    expect(value('Do you currently reside in the United States?', yesNo, contextFor('Canada'))).toBe('unknown');
    expect(value('Do you reside in the United States and within 50 miles of Dallas?', yesNo)).toBe('unknown');
  });

  it('the disability form\'s "I do not want to answer"', () => {
    expect(value('Disability Status', { options: ['Yes, I have a disability', 'No, I do not have a disability', 'I do not want to answer'] })).toBe('I do not want to answer');
  });

  it('age, start date, notice, applied before, visa support and education', () => {
    expect(value('Are you 18 or older?', yesNo)).toBe('Yes');
    expect(value('Are you 21 or older?', yesNo)).toBe('unknown');
    expect(value('When would you be able to start?')).toBe('3 weeks after an offer');
    expect(value('When is the earliest you could start?')).toBe('3 weeks after an offer');
    expect(value('When did you start your current role?')).not.toBe('3 weeks after an offer');
    expect(value('How many weeks notice do you need to give?')).toBe('3 weeks');
    expect(value('How many weeks notice do you need to give?', { type: 'number' })).toBe('3');
    expect(value('Notice period', { type: 'number' })).toBe('unknown'); // days, weeks or months?
    expect(value('Have you applied to Acme before?', yesNo)).toBe('No');
    expect(value('Do you require any type of visa support to work in the US?', yesNo)).toBe('No');
    expect(value('Do you need relocation or immigration assistance?', yesNo)).toBe('unknown');
    expect(value('What is your highest level of education?', { options: ['High school', "Bachelor's Degree"] })).toBe("Bachelor's Degree");
    expect(value('What is the highest level of math you have taught?')).toBe('unknown');
    expect(value('How did you first hear about us?')).toBe('Company website');
  });

  it('never reports a box that must be ticked as answered by leaving it empty', () => {
    expect(value('I require visa sponsorship', { type: 'checkbox' })).toBe('unknown');
    expect(value('I require visa sponsorship', { type: 'checkbox', required: false })).toBe(false);
  });

  it('never puts text into a drop-down that does not offer it', () => {
    expect(value('Phone type', { options: ['Mobile', 'Home'] })).toBe('unknown');
    expect(value('When can you start?', { options: ['Now', '3 weeks after an offer'] })).toBe('3 weeks after an offer');
  });
});
