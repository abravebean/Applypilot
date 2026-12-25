import { HttpError } from '@applypilot/core/discovery/http.ts';
import { expect, it } from 'vitest';
import { workingUrl } from '@applypilot/core/discovery/working-url.ts';
import { checkLinks, withWorkingLink, type LinkStates } from '../src/links.ts';

const ASHBY = 'https://jobs.ashbyhq.com/Acme/1daab553-be06-4529-9a6f-85477e8363d4';
const OWN = 'https://www.globex.example/careers?gh_jid=4567';
const FORM = 'https://job-boards.greenhouse.io/embed/job_app?for=globex&token=4567';
const job = (board: string, url: string, lastSeen = '2026-12-25') => ({ board, url, lastSeen });

/** Looks at boards whose pages answer as `pages` says (200 where it says nothing). */
async function look(boards: Record<string, Array<ReturnType<typeof job>>>, pages: Record<string, number>, links: LinkStates = {}, over: { allowed?: boolean; late?: boolean } = {}) {
  const asked: string[] = [];
  const found = await checkLinks({
    boards: Object.entries(boards).map(([key, jobs]) => ({ key, jobs: async () => jobs })),
    links,
    today: '2026-12-25',
    open: async (url) => {
      asked.push(url);
      if ((pages[url] ?? 200) !== 200) throw new HttpError(pages[url]!, url, 'no');
    },
    allowed: async () => over.allowed ?? true,
    until: () => over.late ?? false,
  }, 1);
  return { found, asked, links };
}

it('knows the page behind an employer’s own site', () => {
  expect(workingUrl('ashby:acme', ASHBY)).toBe(`${ASHBY}?embed=js`);
  expect(workingUrl('greenhouse:globex', OWN)).toBe(FORM);
  for (const [board, url] of [['greenhouse:globex', 'https://job-boards.greenhouse.io/globex/jobs/4567'], ['greenhouse:globex', 'https://boards.greenhouse.io/globex/jobs/4567?gh_jid=4567'], ['greenhouse:globex', 'https://globex.example/jobs/4567'], ['lever:acme', 'https://jobs.lever.co/acme/1'], ['ashby:acme', 'nonsense']]) expect(workingUrl(board!, url!), url).toBeNull();
});

it('marks a board whose jobs are not found, and leads its jobs to the page that works', async () => {
  const { links, found } = await look({ 'ashby:acme': [job('ashby:acme', ASHBY)], 'greenhouse:globex': [job('greenhouse:globex', OWN)] }, { [ASHBY]: 404, [OWN]: 410 });
  expect(found).toEqual({ checked: 2, dead: 2 });
  expect(withWorkingLink(job('ashby:acme', ASHBY), links).url).toBe(`${ASHBY}?embed=js`);
  expect(withWorkingLink(job('greenhouse:globex', OWN), links).url).toBe(FORM);
  expect(withWorkingLink(job('ashby:other', ASHBY), links).url).toBe(ASHBY);
});

it('leaves a board alone when its page opens, or when nobody can say', async () => {
  for (const status of [200, 403, 429, 503]) expect((await look({ 'ashby:acme': [job('ashby:acme', ASHBY)] }, { [ASHBY]: status })).links['ashby:acme'], String(status)).toEqual({ day: '2026-12-25' });
  expect((await look({ 'ashby:acme': [job('ashby:acme', ASHBY)] }, { [ASHBY]: 404 }, {}, { allowed: false })).asked).toEqual([]);
  // What was known stays known through a night of robot checks, and goes once the page is back.
  expect((await look({ 'ashby:acme': [job('ashby:acme', ASHBY)] }, { [ASHBY]: 403 }, { 'ashby:acme': { day: '2026-12-10', dead: true } })).links['ashby:acme']).toEqual({ day: '2026-12-25', dead: true });
  expect((await look({ 'ashby:acme': [job('ashby:acme', ASHBY)] }, {}, { 'ashby:acme': { day: '2026-12-10', dead: true } })).links['ashby:acme']).toEqual({ day: '2026-12-25' });
});

it('does not take one closed job for a dead board', async () => {
  const [closed, open] = [`${ASHBY}0`, ASHBY];
  const { links, asked } = await look({ 'ashby:acme': [job('ashby:acme', closed), job('ashby:acme', open), job('ashby:acme', `${ASHBY}9`, '2026-12-20')] }, { [closed]: 404, [`${closed}?embed=js`]: 404 });
  expect(links['ashby:acme']).toEqual({ day: '2026-12-25' });
  expect(asked).toEqual([closed, `${closed}?embed=js`, open]);
});

it('looks once a week, asks nothing of boards on the system’s own pages, and stops in time', async () => {
  const boards = { 'ashby:acme': [job('ashby:acme', ASHBY)] };
  expect((await look(boards, {}, { 'ashby:acme': { day: '2026-12-20' } })).asked).toEqual([]);
  expect((await look(boards, {}, { 'ashby:acme': { day: '2026-12-18' } })).asked).toEqual([ASHBY]);
  expect((await look({ 'greenhouse:globex': [job('greenhouse:globex', 'https://job-boards.greenhouse.io/globex/jobs/4567')] }, {})).asked).toEqual([]);
  expect((await look(boards, {}, {}, { late: true })).links).toEqual({});
});
