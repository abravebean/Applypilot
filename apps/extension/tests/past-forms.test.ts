import { describe, expect, it } from 'vitest';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { asOnResume } from '../src/filler/past-forms.ts';

const master = {
  experience: [
    { id: 'a', title: 'Cook', company: 'Blue Fork', location: 'Boise, ID', start: '2024-05', end: 'present', bullets: [{ id: '1', text: 'Made 90 meals a day.' }, { id: '2', text: 'Trained two cooks.' }] },
    { id: 'b', title: 'Server', company: 'Red Spoon', location: 'Remote', start: '2022', end: '2024-04', bullets: [] },
  ],
  education: [{ line: 'Bright Assembly, Software Development Bootcamp Sep 2022 – Mar 2023' }],
} as unknown as MasterResume;

describe('what the page wrote is as on the resume', () => {
  const cook = (label: string, shown: string) => asOnResume(master, 'job', 'Cook, Blue Fork', label, shown);
  it.each([['Company Name (required)', 'BLUE FORK'], ['Position', 'Cook'], ['City', 'Boise'], ['State', 'ID'], ['State', 'Idaho'], ['Country', 'United States'], ['Start Date', '05/2024'], ['Start Date', 'May 2024'], ['Start Date', '2024-05'], ['Currently Working Here', 'ticked'], ['Responsibilities', '• Made 90 meals a day.\n• Trained two cooks.']])('%s: %s', (l, v) => expect(cook(l, v)).toBe(true));
  it.each([['Company Name', 'Blue'], ['Start Date', '06/2024'], ['Start Date', '2024'], ['Start Date', '05/12/2024'], ['End Date', '05/2024'], ['State', 'IN'], ['Country', 'Canada'], ['Responsibilities', 'Made 90 meals a day.\nRan the kitchen.'], ['Company Phone Number', '555'], ['Position', '']])('to check: %s: %s', (l, v) => expect(cook(l, v)).toBe(false));
  it('a job with no place, and a school', () => {
    expect(asOnResume(master, 'job', 'Server, Red Spoon', 'Country', 'United States')).toBe(false);
    expect(asOnResume(master, 'job', 'Server, Red Spoon', 'End Date', '04/2024')).toBe(true);
    expect(asOnResume(master, 'job', 'Server, Red Spoon', 'Start Date', '01/2022')).toBe(false);
    const school = (l: string, v: string) => asOnResume(master, 'school', 'Bright Assembly', l, v);
    expect([school('School Name', 'Bright Assembly'), school('Area of Study', 'Software Development Bootcamp'), school('Did you Graduate?', 'Yes'), school('Degree Obtained', 'Other')]).toEqual([true, true, false, false]);
  });
});
