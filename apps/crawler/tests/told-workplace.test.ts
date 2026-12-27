import { describe, expect, it } from 'vitest';
import { parseAshby } from '@applypilot/core/discovery/sources/ashby.ts';
import { parseGreenhouse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { parseLever } from '@applypilot/core/discovery/sources/lever.ts';
import { taggedWorkplace, workplaceFrom } from '../src/classify.ts';
import { parseBreezy, parseRecruitee } from '../src/sources/index.ts';

const acme = { name: 'Acme', ats: 'ashby' as never, board: 'acme' };

describe('where the work is done, as the board itself says it', () => {
  it('is read from Ashby', () => {
    const job = (workplaceType: string) => parseAshby({ jobs: [{ id: '1', title: 'Analyst', location: 'Denver', workplaceType, jobUrl: 'https://jobs.ashbyhq.com/acme/1' }] }, acme)[0]!.told;
    expect(['Hybrid', 'OnSite', 'Remote', ''].map(job)).toEqual(['hybrid', 'onsite', undefined, undefined]);
  });
  it('is read from Lever', () => {
    const job = (workplaceType: 'remote' | 'hybrid' | 'onsite' | 'unspecified') => parseLever([{ id: '1', text: 'Analyst', hostedUrl: 'https://jobs.lever.co/acme/1', workplaceType }], acme)[0]!.told;
    expect((['hybrid', 'onsite', 'remote', 'unspecified'] as const).map(job)).toEqual(['hybrid', 'onsite', undefined, undefined]);
  });
  it('is read from the fields an employer adds to its Greenhouse board', () => {
    const job = (name: string, value: unknown) => parseGreenhouse({ jobs: [{ id: 1, title: 'Analyst', absolute_url: 'https://job-boards.greenhouse.io/acme/jobs/1', metadata: [{ name: 'Team', value: 'Hybrid' }, { name, value }] }] }, acme)[0]!.told;
    expect([job('Workplace Type', 'Hybrid'), job('Work Environment', ['In-Person']), job('Remote', 'In-office'), job('Workplace Type', 'Onsite 5 Days')]).toEqual(['hybrid', 'onsite', 'onsite', 'onsite']);
    expect([job('Workplace Type', 'Remote'), job('Work Environment', ['Hybrid', 'In-Person']), job('Interview location', 'Onsite'), job('Workplace', null)]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('is read from Recruitee, unless an offer is open in several ways', () => {
    const job = (o: object) => parseRecruitee({ offers: [{ id: 1, title: 'Analyst', slug: 'analyst', city: 'Denver', ...o }] } as never, 'acme').postings[0]!.told;
    expect([{ hybrid: true }, { on_site: true }, { hybrid: true, on_site: true }, { remote: true, hybrid: true }, {}].map(job)).toEqual(['hybrid', 'onsite', undefined, undefined, undefined]);
  });
  it('is read from Breezy, which calls hybrid jobs remote too', () => {
    const job = (value: string | null) => {
      const p = parseBreezy([{ id: '1', name: 'Analyst', location: { city: 'Denver', state: { name: 'Colorado' }, is_remote: true, remote_details: value ? { value } : null } }], 'acme').postings[0]!;
      return [p.locations, p.remote, p.told];
    };
    expect(job('hybrid')).toEqual([['Denver, Colorado'], undefined, 'hybrid']);
    for (const value of ['remote', 'remote-location', null]) expect(job(value)).toEqual([['Denver, Colorado', 'Remote (unspecified)'], true, undefined]);
  });
  it('goes before a guess from the text, but not before a remote or hybrid place', () => {
    expect(workplaceFrom(['Denver, CO'], '', undefined, 'hybrid')).toBe('hybrid');
    expect(workplaceFrom(['Denver, CO'], 'We offer hybrid work.', undefined, 'onsite')).toBe('onsite');
    expect(workplaceFrom(['Remote - US'], '', undefined, 'onsite')).toBe('remote');
  });
});

it.each([
  ['Apply today. #LI-Hybrid', 'hybrid'],
  ['#LI - Hybrid', 'hybrid'],
  ['#LI-AB1 #LI-Onsite', 'onsite'],
  ['#LI-On-site', 'onsite'],
  ['#LI-Remote', undefined],
  ['#LI-Remote #LI-Hybrid', undefined],
  ['#LI-Remote - This is a remote position', undefined],
  ['#LI-JD1', undefined],
  ['We are on LI - hybrid roles only', undefined],
] as const)('the tag in %j says %s', (text, want) => expect(taggedWorkplace(text)).toBe(want));
