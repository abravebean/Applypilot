import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../../src/apply/questions.ts';

const contextWith = (sponsorship: boolean) => ({
  config: {
    profile: { contact: { legal_first_name: 'Ana', legal_last_name: 'Example', email: 'ana@example.com', phone: '(555) 010-0100' }, current_location: { city: 'Austin', state: 'TX', country: 'US' } },
    answers: {
      work_authorization: { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: sponsorship },
      compensation: { expected_annual_salary_usd: 90_000 },
      availability: { start_date_answer: 'Two weeks' },
      relocation: { willing_to_relocate: true },
      travel: { willing: true },
      work_arrangement: { preferred: 'remote', accepts: ['remote', 'hybrid', 'onsite'] },
      legal: { over_18: true, background_check_ok: true, drug_screen_ok: true, bound_by_non_compete_or_non_solicit: false, relative_employed_by_company: false, drivers_license: true, active_security_clearance: false },
      standing: { essential_duties_ok: true, reliable_transportation: true },
      consent: { data_processing: true, text_messages: true },
    },
    targets: { role_family: 'qa', locations: { metro: { cities: ['Austin'] } } },
  },
  resumePath: 'r.pdf',
  source: 'greenhouse',
}) as unknown as AnswerContext;
const radio: Partial<FormField> = { type: 'radio', options: ['Yes', 'No'] };
const said = (label: string, sponsorship = false, field = radio) => {
  const a = answerField({ label, type: 'text', required: true, ...field }, contextWith(sponsorship));
  return 'value' in a ? a.value : a.kind;
};

describe('BUG-34: a question whose Yes means trouble gets the Yes of the plain one', () => {
  it.each([
    'Is there anything preventing you from working onsite?',
    'Is there any reason you could not work onsite?',
    'Would anything prevent you from working in the office 3 days a week?',
    'This role is hybrid. Do you have any concerns about working onsite?',
    'Do you have any objection to working in the office?',
    'Would you mind working onsite?',
    'Would you avoid a hybrid schedule?',
    'Would you rather work remotely than onsite?',
    'Are you hesitant to work onsite?',
    'Have you worked onsite before?',
    'Is there anything that would prevent you from relocating?',
    'Do you have any reservations about relocating?',
    'Is there any reason you would not pass a background check?',
    'Would you be uncomfortable consenting to a background check?',
    'Is there any reason you could not pass a drug screen?',
    "Do you have any restrictions on your driver's license?",
    'Do you have any restrictions on your work authorization?',
    'Is your work authorization temporary?',
    'Is your work authorization pending?',
    'Is your work authorization tied to a specific employer?',
    'Does your right to work have an end date?',
    'Are you still applying for authorization to work in the US?',
    'Is it false that you are at least 18?',
    'Do you withhold consent to the processing of your personal data?',
  ])('leaves it to the person: %s', (label) => expect(said(label)).toBe('unknown'));

  it.each([
    'Can you confirm you will not need visa sponsorship?',
    'Please confirm that you do not require sponsorship.',
    "Do you confirm that you won't require sponsorship now or in the future?",
    'Is it correct that you do not need sponsorship?',
  ])('says what is true when asked to confirm no sponsorship is needed: %s', (label) => {
    expect(said(label, false)).toBe('Yes');
    expect(said(label, true)).toBe('No');
  });

  it.each([
    'Will you now or in the future require sponsorship?',
    'Will you require sponsorship? If you do not require sponsorship, select No.',
    'Please confirm: will you require visa sponsorship? You will not be considered if you require it.',
    'Is it true that you will need sponsorship?',
  ])('still answers the plain sponsorship question: %s', (label) => {
    expect(said(label, false)).toBe('No');
    expect(said(label, true)).toBe('Yes');
  });

  it('leaves how long a permit lasts to someone who needs sponsorship', () => {
    const label = 'Will your work authorization remain valid for the next 3 years?';
    expect(said(label, true)).toBe('unknown');
    expect(said(label, false)).toBe('Yes');
  });

  it.each([
    'Are you legally authorized to work in the U.S. without any restrictions?',
    'Are you authorized to work in the United States for any employer?',
    'Can you provide proof of work authorization?',
    'Are you able to work onsite in Austin, TX?',
    'Are you comfortable working hybrid?',
    'Are you willing to complete a background check?',
    'Are you willing to travel up to 25%?',
    'Would you relocate for this role?',
    "Do you have a valid driver's license?",
  ])('still answers the plain question: %s', (label) => expect(said(label)).toBe('Yes'));
});
