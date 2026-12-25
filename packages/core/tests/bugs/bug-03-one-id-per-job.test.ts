import { expect, it } from 'vitest';
import { applicationId, earlierIds, postingKey, sha256Hex } from '../../src/apply/application-id.ts';

it.each([
  ['https://boards.greenhouse.io/acme/jobs/4012345', 'https://job-boards.greenhouse.io/acme/jobs/4012345'],
  ['https://boards.eu.greenhouse.io/acme/jobs/4012345', 'https://job-boards.eu.greenhouse.io/acme/jobs/4012345?gh_src=x'],
  ['https://boards.greenhouse.io/embed/job_app?for=acme&token=4012345', 'https://job-boards.greenhouse.io/acme/jobs/4012345'],
  ['https://acme.com/careers#/job/1', 'https://acme.com/careers#/job/1/apply'],
  ['https://acme.com/jobs/4012345', 'https://acme.com/jobs/4012345#/apply'],
  ['https://acme.com/jobs/4012345', 'https://acme.com/jobs/4012345#section-2'],
])('BUG-3: %s and %s are one job', (a, b) => expect(postingKey(a)).toBe(postingKey(b)));

it.each([
  ['https://acme.com/careers#/job/1', 'https://acme.com/careers#/job/2'],
  ['https://boards.greenhouse.io/acme/jobs/4012345', 'https://job-boards.greenhouse.io/other/jobs/4012345'],
])('BUG-3: %s and %s are two', (a, b) => expect(postingKey(a)).not.toBe(postingKey(b)));

it('BUG-3: an application recorded under an earlier id is still found', async () => {
  const me = 'pat@example.com';
  /** As ids were made before. */
  const old = async (key: string) => `app_${(await sha256Hex(`${me}\n${key}`)).slice(0, 24)}`;
  const now = 'https://job-boards.greenhouse.io/acme/jobs/4012345';
  expect(await earlierIds(me, now)).toEqual(expect.arrayContaining([await old('boards.greenhouse.io/acme/jobs/4012345'), await old('boards.greenhouse.io/embed/job_app?for=acme&token=4012345')]));
  expect(await applicationId(me, now)).toBe(await old('job-boards.greenhouse.io/acme/jobs/4012345'));
  expect(await earlierIds(me, 'https://acme.com/careers#/job/1')).toEqual([await old('acme.com/careers')]);
  expect(await earlierIds(me, 'https://acme.com/jobs/4012345')).toEqual([]);
});
