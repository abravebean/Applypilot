import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { fillPayload, fromBase64, samePosting, formOfPosting } from '../src/fill-context.ts';
import { markApplied } from '../src/applications.ts';
import { refreshFeed } from './seed-feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

describe('fill context for a form filler', () => {
  it('matches a form page to its job, including Greenhouse embeds and /apply steps', () => {
    const job = 'https://job-boards.greenhouse.io/denverhealth/jobs/101';
    expect(samePosting('https://job-boards.greenhouse.io/denverhealth/jobs/101?gh_src=x#app', job)).toBe(true);
    expect(samePosting('https://jobs.lever.co/acme/abc-123/apply', 'https://jobs.lever.co/acme/abc-123')).toBe(true);
    expect(samePosting('https://job-boards.greenhouse.io/denverhealth/jobs/1010', job)).toBe(false);
    expect(samePosting('not a url', job)).toBe(false);
    // Company career pages tell jobs apart by query: one Acme page must not match another Acme job.
    expect(samePosting('https://acme.com/careers?gh_jid=456', 'https://acme.com/careers?gh_jid=123')).toBe(false);
    expect(samePosting('https://acme.com/careers?gh_jid=123&utm_source=x', 'https://acme.com/careers?gh_jid=123')).toBe(true);
    expect(samePosting('https://acme.com/careers/other', 'https://acme.com/careers')).toBe(false);
  });

  it('gives the filler her answers and this job\'s one-page resume as a file; nothing before setup', async () => {
    const kv = memoryKV();
    expect(await fillPayload(kv, 'https://job-boards.greenhouse.io/denverhealth/jobs/101')).toEqual({ ok: false, reason: 'setup' });
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: boardFetch() }));
    const ctx = (await fillPayload(kv, 'https://job-boards.greenhouse.io/embed/job_app?for=denverhealth&token=101')) as Extract<Awaited<ReturnType<typeof fillPayload>>, { ok: true }>;
    expect(ctx.job?.title).toBe('Registered Nurse - Telemetry');
    expect(ctx.config.answers.work_authorization.authorized_to_work_in_us).toBe(true);
    expect(Object.values(ctx.config.answers.eeo).every((v) => v === 'decline')).toBe(true);
    expect(ctx.resume?.name).toBe('Maria_Lopez_Resume.pdf');
    expect((await PDFDocument.load(fromBase64(ctx.resume!.base64))).getPageCount()).toBe(1);
    // A form for a job she never saw still gets her answers, but no guessed resume.
    const other = await fillPayload(kv, 'https://jobs.lever.co/acme/xyz');
    expect(other).toMatchObject({ ok: true, job: null, resume: null });
  });
});

describe('fill payload sent to the page', () => {
  const url = 'https://job-boards.greenhouse.io/denverhealth/jobs/101';
  const ready = async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: boardFetch() }));
    return kv;
  };

  it('says "set up first" before setup, and never sends anything to fill', async () => {
    expect(await fillPayload(memoryKV(), url)).toEqual({ ok: false, reason: 'setup' });
  });

  it('carries her answers, the resume and a cover letter built from it, as plain data a message can hold', async () => {
    const p = await fillPayload(await ready(), url);
    if (!p.ok) throw new Error('expected a payload');
    expect(p.source).toBe('greenhouse');
    expect(p.job?.title).toBe('Registered Nurse - Telemetry');
    expect(p.appliedAt).toBeNull();
    expect(p.resume?.name).toBe('Maria_Lopez_Resume.pdf');
    expect((await PDFDocument.load(fromBase64(p.resume!.base64))).getPageCount()).toBe(1);
    expect(p.coverLetter?.text).toContain('Dear Denver Health Hiring Team');
    expect(p.coverLetter?.why).toMatch(/^I’d like to work at Denver Health/);
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it('refuses to fill a job she already applied to (never apply twice)', async () => {
    const kv = await ready();
    const job = (await fillPayload(kv, url)) as Extract<Awaited<ReturnType<typeof fillPayload>>, { ok: true }>;
    await markApplied(kv, job.job!.id, new Date('2026-12-11T15:00:00Z'));
    const again = await fillPayload(kv, url);
    expect(again).toMatchObject({ ok: true, appliedAt: '2026-12-11T15:00:00.000Z', resume: null, coverLetter: null });
  });

  it('a form for a job not in her list gets her answers and the source from the page, but no resume', async () => {
    const p = await fillPayload(await ready(), 'https://jobs.lever.co/acme/7a1b2c3d-0000-4000-8000-000000000000/apply');
    expect(p).toMatchObject({ ok: true, source: 'lever', job: null, resume: null, coverLetter: null });
  });
});

describe('formOfPosting', () => {
  it.each([
    ['https://acme.bamboohr.com/careers/123', 'https://acme.bamboohr.com/careers/123', true],
    ['https://apply.workable.com/acme/j/A1B2C3/', 'https://apply.workable.com/acme/j/A1B2C3/apply/', true],
    ['https://acme.recruitee.com/o/qa-engineer?utm_source=x', 'https://acme.recruitee.com/o/qa-engineer/c/new', true],
    ['https://acme.com/careers?job=55', 'https://acme.com/careers?job=55&step=2', true],
    ['https://acme.com/careers?job=55', 'https://acme.com/careers?job=56', false],
    ['https://acme.com/jobs#/view/55', 'https://acme.com/jobs#/view/56', false],
    ['https://acme.com/jobs/12', 'https://acme.com/jobs/123', false],
    ['https://acme.com/careers', 'https://acme.com/careers/123', false], // which job was open there?
    ['https://acme.com/jobs/12', 'https://other.com/jobs/12', false],
    ['', 'https://acme.com/jobs/12', false],
  ])('%s and %s: %s', (posting, form, same) => expect(formOfPosting(posting, form)).toBe(same));
});
