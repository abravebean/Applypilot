import { expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { packOf } from '@applypilot/web/src/shared.ts';
import { SITE } from '../../src/index-feed.ts';
import { saveSetup } from '../../src/profile.ts';
import { KEPT_WHOLE, pickFromSite } from '../../src/site-fill.ts';
import { getJobs, getResumes, KEYS, memoryKV } from '../../src/store.ts';
import { nurseSetup, packed } from '../helpers.ts';

const TEXT = 'Active Colorado RN license. 2+ years of acute care.';
const http = new PoliteHttp({
  userAgent: 'test', minIntervalMs: 0, sleep: async () => {},
  fetchImpl: (async (url: string) => {
    const jobs = ['newjob77', 'job00000'].filter((id) => String(url).startsWith(`${SITE}/${packOf(id)}`));
    return packed(jobs.map((id) => ({ id, title: 'Registered Nurse', company: 'UCHealth', location: 'Aurora, CO', states: ['CO'], moreLocations: 0, country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-08', skills: [], yearsMin: null, place: '', otherPlaces: [], description: TEXT, url: `https://job-boards.greenhouse.io/uchealth/jobs/${id === 'newjob77' ? 77 : 1000}` })) as never);
  }) as unknown as typeof fetch,
});

it('BUG-21: the oldest jobs give up their text and resume, but stay known; opened again, one gets its text back', async () => {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup());
  await pickFromSite(kv, http, 'newjob77', new Date('2026-12-08T12:00:00Z'));
  const one = (await getJobs(kv))['index:newjob77']!;
  const many = Object.fromEntries(Array.from({ length: KEPT_WHOLE + 5 }, (_, i) => {
    const id = `index:job${String(i).padStart(5, '0')}`;
    return [id, { ...one, id, applyUrl: `https://job-boards.greenhouse.io/uchealth/jobs/${1000 + i}`, listingUrl: `https://job-boards.greenhouse.io/uchealth/jobs/${1000 + i}`, firstSeenAt: new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString() }];
  }));
  await kv.set(KEYS.jobs, many);
  await kv.set(KEYS.resumes, { 'index:job00000': { ok: true }, 'index:job00100': { ok: true } });

  await pickFromSite(kv, http, 'newjob77', new Date('2026-12-08T12:00:00Z'));
  const jobs = await getJobs(kv);
  expect(Object.keys(jobs)).toHaveLength(KEPT_WHOLE + 6);
  expect(Object.values(jobs).filter((j) => j.descriptionText)).toHaveLength(KEPT_WHOLE);
  expect(jobs['index:newjob77']!.descriptionText).toContain('Colorado RN');
  expect(jobs['index:job00000']).toMatchObject({ title: 'Registered Nurse', descriptionText: '' });
  expect(Object.keys(await getResumes(kv))).toEqual(['index:job00100']);

  expect(await pickFromSite(kv, http, 'job00000')).toMatchObject({ ok: true, jobId: 'index:job00000' });
  expect((await getJobs(kv))['index:job00000']!.descriptionText).toBe(TEXT);
});
