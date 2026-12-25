import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { describe, expect, it } from 'vitest';
import { AD_TITLES, oneRole } from '../src/one-role.ts';
import { townIn } from '../src/place.ts';

const job = (id: number, title: string, company = 'Ads ABA'): IndexedJob => ({ id: `job${id}`, title, company, locations: ['All of New York State'] }) as IndexedJob;
const towns = ['Yonkers, NY', 'Albany, NY', 'Toms River, NJ', 'Austin, TX'];
const ads = Array.from({ length: AD_TITLES }, (_, i) => job(i, `Reason ${i} to Smile in ${towns[i % 4]}: Part Time Behavior Technician`));

describe('one job under hundreds of ad titles', () => {
  it('gets the role’s name and the town its title gives', () => {
    const out = oneRole([...ads, job(900, 'BCBA Supervisor'), job(901, 'Office Manager')]);
    expect(out.slice(0, 4).map((j) => [j.title, j.locations])).toEqual(towns.map((t) => ['Behavior Technician (ABA)', [t]]));
    expect(out.slice(-2).map((j) => j.title)).toEqual(['BCBA Supervisor', 'Office Manager']);
  });
  it('its other roles too, in the state they name when the listed town is elsewhere', () => {
    const bcba = (id: number, title: string) => ({ ...job(id, title), locations: ['Spring, TX'] });
    const out = oneRole([...ads, bcba(1, 'BCBA Across New York, Supervise and Mentor a Caring Team'), bcba(2, 'BCBA in Rockland County, NY: Work From Home'), bcba(3, 'BCBA Across Texas'), bcba(4, 'BCBA Clinical Lead Across Oregon')]).slice(-4);
    expect(out.map((j) => [j.title, j.locations[0]])).toEqual([
      ['Board Certified Behavior Analyst (BCBA)', 'New York, United States'],
      ['Board Certified Behavior Analyst (BCBA)', 'Rockland County, NY'], // only its state before counties had a place on the map
      ['Board Certified Behavior Analyst (BCBA)', 'Spring, TX'],
      ['BCBA Clinical Lead Across Oregon', 'Spring, TX'],
    ]);
  });
  it('one job under the name of every specialty is one posting a town', () => {
    const at = (id: number, title: string, town: string) => ({ ...job(id, title, 'Skilled Wound Care'), locations: [town] });
    const out = oneRole([at(1, 'Plastic Surgeon', 'Tampa, FL'), at(2, 'Wound Care Physician', 'Tampa, FL'), at(3, 'Trauma Surgeon', 'Miami, FL'), at(4, 'General Surgeon', 'Miami, FL'), at(5, 'Office Manager', 'Miami, FL'), job(6, 'Plastic Surgeon', 'City Hospital')]);
    expect(out.map((j) => [j.id, j.title])).toEqual([
      ['job2', 'Wound Care Physician'],
      ['job3', 'Wound Care Physician'],
      ['job5', 'Office Manager'],
      ['job6', 'Plastic Surgeon'],
    ]);
  });
  it('an employer with fewer titles keeps its own words', () => {
    const few = ads.slice(1).map((j) => ({ ...j, company: 'Small Clinic' }));
    expect(oneRole(few)).toBe(few);
  });
});

describe('a town anywhere in an ad', () => {
  it.each([
    ['Be the First Technician on a New Case: Odessa, TX | 15 hrs', 'Odessa, TX'],
    ['Mechanicsville, VA Behavior Technician', 'Mechanicsville, VA'],
    ['ABA Technician in South Salt Lake, UT', 'South Salt Lake, UT'],
    ['Now Hiring Technician Austin, TX', 'Austin, TX'],
    ['Case Manager, RN', ''],
    ['Behavior Technician in New York: We Train You', ''],
  ])('%s → %s', (t, want) => expect(townIn(t)).toBe(want));
});
