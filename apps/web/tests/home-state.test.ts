import { describe, expect, it } from 'vitest';
import { homeStates } from '../src/home-state.ts';

const job = (location: string | null, over: Record<string, unknown> = {}) =>
  ({ company: 'Elm Cabinets', title: 'Material Handler', description: 'Lift and load.', workplace: 'onsite' as const, locations: location === null ? [] : [location], ...over });
const many = (location: string, n = 5) => Array.from({ length: n }, () => job(location));
/** What the last job's place becomes. */
const last = (...jobs: ReturnType<typeof job>[]) => homeStates(jobs).at(-1)!.locations;

describe('a job whose posting leaves its state out', () => {
  it('is in the only state of its employer that has the town', () => {
    expect(last(...many('Lancaster, PA', 3), job('Mifflintown'))).toEqual(['Mifflintown, PA']);
    expect(last(...many('Lancaster, PA', 3), ...many('Dayton, OH', 2), job('Mifflintown'))).toEqual(['Mifflintown, PA']);
  });
  it('is where the employer\u2019s other jobs in that town are', () => {
    expect(last(...many('Princeton, NJ', 3), ...many('Peoria, IL', 2), job('Princeton'))).toEqual(['Princeton, NJ']);
  });
  it('takes the one state all the others are in, and keeps the name of a building', () => {
    expect(last(...many('Raleigh, NC'), job(null))).toEqual(['North Carolina, United States']);
    expect(last(...many('Raleigh, NC'), job('Oak Street Center'))).toEqual(['Oak Street Center, NC']);
    // "PA" alone may be Panama.
    expect(last(...many('Lancaster, PA'), job('PA'))).toEqual(['Pennsylvania, United States']);
  });
  it('believes a title that names the town and its state', () => {
    expect(last(...many('Chattanooga, TN'), job('Charleston', { title: 'School Security Officer - Charleston, SC' }))).toEqual(['Charleston, SC']);
  });
  it('knows a town next to "United States" by the employer’s other jobs there', () => {
    expect(last(...many('Aurora, IL', 3), ...many('Berlin, Germany', 2), job('Aurora, United States'))).toEqual(['Aurora, IL']);
  });
  it.each([
    ['a small town of a name better known elsewhere', [...many('Dallas, TX'), job('Tampa, FL'), job('Dayton, OH'), job('McLean')], ['McLean']],
    ['Puerto Rico, which has a San Juan too', [...many('Austin, TX'), job('San Juan, PR')], ['San Juan, PR']],
    ['a San Juan that may be either', [...many('Austin, TX'), job('San Juan')], ['San Juan']],
    ['the whole country', [...many('Austin, TX'), job('United States')], ['United States']],
    ['two states and no town', [...many('Raleigh, NC'), job('Austin, TX'), job(null)], []],
    ['too few jobs to say', [...many('Raleigh, NC', 2), job(null)], []],
    ['an employer that also hires abroad', [...many('Raleigh, NC'), job('Berlin, Germany'), job(null)], []],
    ['work that travels', [...many('Raleigh, NC'), job(null, { title: 'Traveling Millwright' })], []],
    ['a place that is everywhere', [...many('Raleigh, NC'), job('(Multiple states)')], ['(Multiple states)']],
    ['a remote job', [...many('Raleigh, NC'), job(null, { workplace: 'remote' })], []],
    ['another country\u2019s region', [...many('Raleigh, NC'), job('Chihuahua')], ['Chihuahua']],
  ])('stays as it is: %s', (_, jobs, want) => expect(last(...(jobs as ReturnType<typeof job>[]))).toEqual(want));
});
