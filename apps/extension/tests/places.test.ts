import { describe, expect, it } from 'vitest';
import { dropPlace, placeFor, savePlace, tidyPlaces } from '../src/places.ts';
import { fillSite, JOB_SITES } from '../src/sites.ts';
import { sameApplication, sameForm } from '../src/filler/steps.ts';
import { memoryKV } from '../src/store.ts';

const JOB = 'https://job-boards.greenhouse.io/acme/jobs/12345';
const day = (n: number) => new Date(Date.UTC(2026, 11, n));

describe('saves your place', () => {
  it('keeps what was typed for one form, for two weeks', async () => {
    const kv = memoryKV();
    await savePlace(kv, JOB, { 'Why nursing': 'My aunt.', Bird: 'Owl' }, day(1));
    await savePlace(kv, `${JOB}?gh_src=x`, { Bird: null, Color: 'Teal' }, day(2));
    expect(await placeFor(kv, JOB, day(3))).toEqual({ 'Why nursing': 'My aunt.', Color: 'Teal' });
    expect(await placeFor(kv, 'https://job-boards.greenhouse.io/acme/jobs/54321', day(3))).toBeNull();
    expect(await placeFor(kv, JOB, day(20))).toBeNull();
    await dropPlace(kv, JOB, day(3));
    expect(await placeFor(kv, JOB, day(3))).toBeNull();
  });
  it('never writes down ID numbers, health or demographics', async () => {
    const kv = memoryKV();
    await savePlace(kv, JOB, { 'Social Security number': '1', Gender: 'Female', 'Do you have a disability?': 'No', Note: '123-45-6789', Odd: 5 }, day(1));
    expect(await placeFor(kv, JOB, day(1))).toBeNull();
  });
  it('takes out what was kept before the rule knew it is private', async () => {
    const at = day(1).toISOString();
    const kv = memoryKV({ places: [{ url: JOB, at, answers: { 'Driver’s License #': 'X000', Bird: 'Owl' } }, { url: `${JOB}9`, at, answers: { 'Account #': '1' } }] });
    await tidyPlaces(kv, day(2));
    expect(kv.data['places']).toEqual([{ url: JOB, at, answers: { Bird: 'Owl' } }]);
  });
  it('tells one job from another when both carry the same client number', () => {
    const at = (job: string) => `https://workforcenow.adp.com/apply?cid=77001&jobId=${job}`;
    expect(sameForm(at('5001'), at('5002'))).toBe(false);
    expect(sameApplication(at('5001'), at('5002'))).toBe(false);
    expect(sameForm('https://jobs.example.com/careers', 'https://jobs.example.com/careers?id=9')).toBe(false);
  });
  it('names the site a form is on', () => {
    expect(fillSite('https://acme.wd1.myworkdayjobs.com/x/apply')).toBe('myworkdayjobs.com');
    expect(fillSite('https://job-boards.eu.greenhouse.io/a/jobs/1')).toBe('greenhouse.io');
    for (const u of ['https://www.linkedin.com/jobs', 'https://acme.com/apply', 'http://jobs.lever.co/a', 'https://evil-greenhouse.io/']) expect(fillSite(u)).toBeNull();
    for (const h of JOB_SITES) expect(fillSite(`https://${h.replace('*', 'a')}/`)).not.toBeNull();
  });
});
