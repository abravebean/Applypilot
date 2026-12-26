import { describe, expect, it } from 'vitest';
import { answerField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** Local jobs ask whether you live near, and Fill left it empty though setup has the city and the ones they commute to. */
const setup = {
  id: 'pat',
  managedBy: 'Sam Example',
  contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199', linkedin: 'https://www.linkedin.com/in/pat-example-000' },
  location: { city: 'Aurora', state: 'CO' },
  experienceYears: 3,
  master: { contact: { name: 'Pat Example', location: 'Aurora, CO', phone: '555-010-0199', email: 'pat@example.com' }, summaries: [{ id: 's1', approved: true, text: 'Line cook.' }], skills: [{ category: 'Kitchen', items: ['Grill'] }], experience: [{ id: 'e1', title: 'Line Cook', company: 'Globex Diner', location: 'Aurora, CO', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Ran the grill station.' }] }], projects: [], certifications: [], education: [] },
  targets: { titles: ['Cook'], nearbyCities: ['Denver', 'Lakewood', 'Arlington', 'Cheyenne, WY'], remoteUs: true, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: 50000, noticeWeeks: 2, willingToRelocate: false, arrangements: ['remote', 'hybrid', 'onsite'], over18: true, backgroundCheckOk: true, consentDataProcessing: true, heardFrom: 'Company website' },
  authorization: null,
} as unknown as PersonSetup;

const ask = (label: string, places?: string[], arrangements?: string[]) => {
  const config = configFromSetup({ ...setup, answers: { ...setup.answers, ...(arrangements ? { arrangements } : {}) } } as PersonSetup);
  const answer = answerField({ label, type: 'radio', required: true, options: ['Yes', 'No'] }, { config, resumePath: '/r.pdf', source: 'greenhouse', ...(places ? { places } : {}) });
  return 'value' in answer ? answer.value : answer.kind;
};

describe('do you live near our office?', () => {
  it.each([
    'Are you local to the Denver area?',
    'Do you currently live in the Denver metro area?',
    'Are you in commuting distance of Lakewood, CO?',
    'Are you located in the Denver area, and can you come on-site 5 days a week?',
    'Are you able/willing to commute to Lakewood, CO 5 days a week (Monday through Friday)?',
    'This is a fully onsite position located in Denver, CO. Would this location be a reasonable daily commute for you?',
    'Are you within commuting distance of Cheyenne, WY?',
    'Do you currently live in Aurora?',
    'Do you live in Colorado?',
  ])('Yes: %s', (label) => expect(ask(label)).toBe('Yes'));

  it('goes by where the posting says the job is', () => {
    const label = 'Are you local and within commuting distance to this job?';
    expect(ask(label, ['Denver, CO'])).toBe('Yes');
    expect(ask(label, ['Boise, ID'])).toBe('unknown');
    expect(ask(label, ['Denver, CO', 'Boise, ID'])).toBe('unknown');
    expect(ask(label)).toBe('unknown');
    expect(ask('Are you local to Arlington?', ['Arlington, VA'])).toBe('unknown');
  });

  it.each([
    'Do you live in Denver?',
    'Are you local to Arlington, VA?',
    'Are you located outside the Denver area?',
    'Are you not local to Denver?',
    'Do you live more than 50 miles from Denver?',
    'Are you located within 10 miles of Denver, CO?',
    'Do you live in Aurora and have a car?',
    'Do you live near a Denver light rail station?',
    'Do you live with anyone who works here?',
    'Are you currently based in the San Francisco Bay Area?',
    'Do you reside in Iowa?',
  ])('left for the person: %s', (label) => expect(ask(label)).toBe('unknown'));

  it('says Yes to coming in only to someone who takes that work', () => {
    const daily = 'Are you located in the Denver area, and can you come on-site 5 days a week?';
    expect(ask(daily, undefined, ['remote', 'hybrid'])).toBe('unknown');
    expect(ask('Are you able to commute to our Denver, CO office 2 days a week?', undefined, ['hybrid'])).toBe('Yes');
    expect(ask('Are you able to commute to our Denver, CO office 2 days a week?', undefined, ['remote'])).not.toBe('Yes');
  });
});
