import { describe, expect, it } from 'vitest';
import { indexPostings } from '../src/crawl.ts';
import { dedupeJobs } from '../src/dedupe.ts';
import { seedsFromText } from '../src/seeds.ts';
import { parseRecruitee } from '../src/sources/index.ts';
import { trustedUrl, untrustedReason } from '../src/trust.ts';
import type { IndexedJob, Posting, Seed } from '../src/types.ts';

const post = (over: Partial<Posting>): Posting => ({ sourceJobId: '1', title: 'Data Analyst', locations: ['Austin, TX'], description: 'Analyze data with SQL.', url: '', postedAt: null, ...over });

describe('recruitee', () => {
  it('finds boards in links and reads published offers with a link on the company board', () => {
    expect(seedsFromText('apply at https://northwind.recruitee.com/o/data-analyst', 'Northwind')).toEqual([{ ats: 'recruitee', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.recruitee.com/ and https://support.recruitee.com/')).toEqual([]);
    const read = parseRecruitee({ offers: [
      { id: 7, slug: 'data-analyst', title: 'Data Analyst', status: 'published', company_name: 'Northwind', description: '<p>Analyze <b>data</b></p>', requirements: '<ul><li>SQL</li></ul>', city: 'Amsterdam', country: 'Netherlands', remote: true, published_at: '2026-12-01 10:00:00 UTC' },
      { id: 8, slug: 'old', title: 'Old role', status: 'closed' },
    ] }, 'northwind');
    expect(read.company).toBe('Northwind');
    expect(read.postings).toHaveLength(1);
    expect(read.postings[0]).toMatchObject({ sourceJobId: '7', url: 'https://northwind.recruitee.com/o/data-analyst', locations: ['Amsterdam, Netherlands', 'Remote (Netherlands)'], remote: true });
    expect(read.postings[0]!.description).toContain('SQL');
  });
});

describe('trusted postings only', () => {
  const lever: Seed = { ats: 'lever', slug: 'acme' };
  it('keeps links on the company’s own board and drops links anywhere else', () => {
    expect(trustedUrl(lever, post({ url: 'https://jobs.lever.co/acme/abc' }))).toBe('https://jobs.lever.co/acme/abc');
    expect(trustedUrl(lever, post({ url: 'https://jobs.lever.co/other-co/abc' }))).toBeNull();
    expect(trustedUrl(lever, post({ url: 'http://jobs.lever.co/acme/abc' }))).toBeNull();
    expect(trustedUrl(lever, post({ url: 'https://apply-now.example.net/acme' }))).toBeNull();
    expect(trustedUrl({ ats: 'ashby', slug: 'acme' }, post({ url: 'https://jobs.ashbyhq.com/acme/123' }))).not.toBeNull();
    expect(trustedUrl({ ats: 'workable', slug: 'acme' }, post({ url: 'https://apply.workable.com/acme/j/AB1/' }))).not.toBeNull();
    expect(trustedUrl({ ats: 'recruitee', slug: 'acme' }, post({ url: 'https://evil.recruitee.com/o/x' }))).toBeNull();
    expect(trustedUrl({ ats: 'workday', slug: 'acme/Ext', host: 'acme.wd5.myworkdayjobs.com' }, post({ url: 'https://acme.wd5.myworkdayjobs.com/Ext/job/x' }))).not.toBeNull();
  });

  it('greenhouse: its own pages or the company page embedding that job; anything else goes to the Greenhouse posting', () => {
    const gh: Seed = { ats: 'greenhouse', slug: 'acme' };
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://job-boards.greenhouse.io/acme/jobs/55' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://acme.example/careers?gh_jid=55' }))).toBe('https://acme.example/careers?gh_jid=55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://acme.example/careers/data-analyst' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'javascript:alert(1)' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
  });

  it('drops template, test and scam postings but keeps real ones', () => {
    const ok = { url: 'https://jobs.lever.co/acme/1' };
    for (const title of ['Default Job Template', 'Test Posting', 'DO NOT APPLY - internal', 'Sample Job', 'Lorem ipsum', 'test']) expect(untrustedReason(lever, post({ ...ok, title }))).toBe('filler');
    expect(untrustedReason(lever, post({ ...ok, description: 'Text our HR on WhatsApp to set up your interview.' }))).toBe('scam');
    expect(untrustedReason(lever, post({ ...ok, description: 'You will purchase equipment with a check we send and be reimbursed.' }))).toBe('scam');
    for (const title of ['Test Engineer', 'QA Test Automation Lead', 'Software Engineer, Templates', 'Demo Engineer']) expect(untrustedReason(lever, post({ ...ok, title }))).toBeNull();
    expect(untrustedReason(lever, post({ ...ok, description: 'We build Signal integrations and a Telegram bot.' }))).toBeNull();
  });

  it('the index skips untrusted postings and counts them', () => {
    const r = indexPostings(lever, { postings: [post({ url: 'https://jobs.lever.co/acme/1' }), post({ sourceJobId: '2', title: 'Default Job Template', url: 'https://jobs.lever.co/acme/2' }), post({ sourceJobId: '3', url: 'https://elsewhere.example/3' })] }, null, '2026-12-01');
    expect(r.jobs.map((j) => j.url)).toEqual(['https://jobs.lever.co/acme/1']);
    expect(r.filtered).toBe(2);
  });
});

describe('one listing per job across boards', () => {
  const job = (over: Partial<IndexedJob>) => ({ id: 'a', board: 'greenhouse:acme', company: 'Acme, Inc.', title: 'Sr. Data Analyst', locations: ['Austin, TX'], description: 'short', firstSeen: '2026-12-01', ...over }) as IndexedJob;
  it('merges the same job from two boards, keeps the fullest copy and order', () => {
    const out = dedupeJobs([
      job({ id: 'gh' }),
      job({ id: 'other', title: 'Product Manager' }),
      job({ id: 'lv', board: 'lever:acme', company: 'ACME', title: 'Senior Data Analyst', locations: ['Austin , TX'], description: 'a much longer description' }),
      job({ id: 'nyc', locations: ['New York, NY'] }),
    ]);
    expect(out.map((j) => j.id)).toEqual(['other', 'lv', 'nyc']);
  });
});
