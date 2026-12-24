import { describe, expect, it } from 'vitest';
import { dedupeJobs } from '../src/dedupe.ts';
import type { IndexedJob } from '../src/types.ts';

const TEXT = `Upstream Rehab looks for a physical therapist. ${'You will treat patients and write plans. '.repeat(15)}`;
let n = 0;
const job = (over: Partial<IndexedJob>): IndexedJob =>
  ({
    id: `id${++n}`,
    board: 'greenhouse:drayer',
    ats: 'greenhouse',
    company: 'Drayer PT',
    title: 'Physical Therapist',
    locations: ['Aberdeen, MD'],
    states: ['MD'],
    country: 'us',
    workplace: 'onsite',
    description: TEXT,
    url: `https://job-boards.greenhouse.io/drayer/jobs/53337${10000 + n}`,
    postedAt: '2026-12-01T10:00:00Z',
    firstSeen: '2026-12-01',
    ...over,
  }) as IndexedJob;
const parent = (over: Partial<IndexedJob> = {}) => job({ board: 'greenhouse:upstream', company: 'Upstream Rehab', ...over });
const names = (jobs: IndexedJob[]) => dedupeJobs(jobs).map((j) => j.company);

describe('one job on the boards of a group and its brand', () => {
  it('shows once, under the name the text uses', () => expect(names([job({}), parent()])).toEqual(['Upstream Rehab']));
  it('or under the smaller board, when the text names neither', () => {
    const d = `${'You will treat patients and write plans. '.repeat(15)}`;
    expect(names([job({ description: d }), parent({ description: d }), parent({ title: 'Cook', description: d })]).sort()).toEqual(['Drayer PT', 'Upstream Rehab']);
  });
  it('stays two when the day, the place or a word differs', () => {
    expect(names([job({}), parent({ postedAt: '2026-12-05T10:00:00Z' })])).toHaveLength(2);
    expect(names([job({}), parent({ locations: ['Boise, ID'] })])).toHaveLength(2);
    expect(names([job({}), parent({ description: `${TEXT} Nights.` })])).toHaveLength(2);
  });
  it('is one with its opening reworded, once two boards share five such jobs', () => {
    const body = 'You will treat patients, write plans of care, teach home exercises and work with the referring doctors in town. After each visit you write down what was done and agree on the next step with the patient and the front desk.';
    const towns = ['Boise, ID', 'Provo, UT', 'Tulsa, OK', 'Waco, TX', 'Reno, NV'];
    const about = (who: string) => `About ${who}: we have been in the community for many years and put people first every day. ${body}`;
    const both = (list: string[], end = '') =>
      list.flatMap((t) => [job({ locations: [t], description: about('Drayer PT'), title: 'Assistant - Float' }), parent({ locations: [t], description: about('Upstream') + end, title: 'Drayer PT - Assistant - Float (Outpatient)', postedAt: '2026-12-05T10:00:00Z' })]);
    expect(names(both(towns))).toEqual(towns.map(() => 'Drayer PT'));
    expect(names(both(towns.slice(0, 4)))).toHaveLength(8);
    const other = towns.flatMap((t) => [job({ locations: [t], description: about('Drayer PT'), title: 'Assistant' }), parent({ locations: [t], description: about('Upstream'), title: 'Physical Therapist' })]);
    expect(names(other)).toHaveLength(10);
  });
  it('is one whatever the day, once two boards share five such jobs', () => {
    const towns = ['Boise, ID', 'Provo, UT', 'Tulsa, OK', 'Waco, TX', 'Reno, NV'];
    const both = (list: string[]) => list.flatMap((t) => [job({ locations: [t] }), parent({ locations: [t], postedAt: '2026-12-05T10:00:00Z' })]);
    expect(names(both(towns))).toHaveLength(5);
    expect(names(both(towns.slice(1)))).toHaveLength(8);
  });
  it('two hotels that share a template keep a job each', () => {
    const hotel = (company: string, id: number) => job({ ats: 'hireology', board: `hireology:${company}`, company, url: `https://careers.hireology.com/${company}/${id}/description` });
    expect(names([hotel('hampton', 2937304), hotel('residence', 2937399)])).toHaveLength(2);
    expect(names([hotel('hampton', 2937304), hotel('hvmg', 2937304)])).toHaveLength(1);
  });
  it('is one when Greenhouse gives both posts the same opening, whatever the day and the text', () => {
    const drayer = (over: Partial<IndexedJob> = {}) => job({ opening: '77', locations: ['Meridian Idaho', 'Meridian, Idaho'], ...over });
    const group = (over: Partial<IndexedJob> = {}) => parent({ opening: '77', locations: ['Action - Meridian, ID', 'Meridian, Idaho'], postedAt: '2026-11-05T10:00:00Z', description: 'Fix garage doors.', ...over });
    expect(names([drayer(), group()])).toHaveLength(1);
    expect(names([drayer(), group({ opening: '78' })])).toHaveLength(2);
    // One opening may be posted for several towns.
    expect(names([drayer(), group({ locations: ['Boise, ID'] })])).toHaveLength(2);
    expect(names([drayer(), drayer({ locations: ['Meridian, Idaho'] })])).toHaveLength(2);
  });
  it('is one when an investor repeats a job word for word and the text names the employer', () => {
    const text = `OpenArt AI makes pictures move. ${'You will plan prices and write reports. '.repeat(15)}`;
    const at = (company: string, over: Partial<IndexedJob> = {}) => job({ ats: 'ashby', board: `ashby:${company}`, company, locations: ['San Carlos, CA'], description: text, url: `https://jobs.ashbyhq.com/${company}/a`, ...over });
    expect(names([at('Embedding VC', { locations: ['San Carlos, California, USA'] }), at('OpenArt AI')])).toEqual(['OpenArt AI']);
    expect(names([at('Embedding VC'), at('Elm Studio')])).toHaveLength(2);
    expect(names([at('Embedding VC', { locations: ['Austin, TX'] }), at('OpenArt AI')])).toHaveLength(2);
  });
  it('short text proves nothing', () => expect(names([job({ description: 'Treat patients.' }), parent({ description: 'Treat patients.' })])).toHaveLength(2));
});
