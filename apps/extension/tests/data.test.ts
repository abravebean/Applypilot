import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { refreshFeed } from './seed-feed.ts';
import { tailorJob } from '../src/tailor.ts';
import { renderResumePdf } from '../src/resume-pdf.ts';
import { markApplied } from '../src/applications.ts';
import { deleteAllData, getApplications, getJobs, memoryKV, SCAN_KEYS } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

const http = (f: typeof fetch) => new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, fetchImpl: f, sleep: async () => {} });

describe('setup', () => {
  it('saves a valid setup and builds the core config: her titles, not the QA rules; EEO declined', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const config = (await getConfig(kv))!;
    expect(config.targets.role_family).toBe('custom');
    expect(config.profile.managed_by).toBeUndefined();
    expect(config.profile.current_location.timezone).toBe('America/Denver');
    expect(Object.values(config.answers.eeo).every((v) => v === 'decline')).toBe(true);
    expect(config.answers.work_authorization).toEqual({ authorized_to_work_in_us: true, requires_sponsorship_now_or_future: false });
  });

  it('keeps a US status given in setup, and sets none when both are ticked Yes', async () => {
    const base = await nurseSetup();
    const statusFor = async (extra: object) => {
      const kv = memoryKV();
      await saveSetup(kv, { ...base, answers: { ...base.answers, ...extra } });
      return (await getConfig(kv))!.answers.work_authorization.us_status;
    };
    expect(await statusFor({ usCitizen: true })).toBe('citizen');
    expect(await statusFor({ usCitizen: false, greenCard: true })).toBe('permanent_resident');
    expect(await statusFor({ usCitizen: true, greenCard: true })).toBeUndefined();
    expect(await statusFor({ usCitizen: false })).toBeUndefined();
  });

  it('refuses a setup with missing answers, and saves nothing', async () => {
    const kv = memoryKV();
    const bad = { ...(await nurseSetup()), answers: { authorizedToWorkInUs: true } };
    await expect(saveSetup(kv, bad)).rejects.toThrow(/answers/);
    expect(kv.data).toEqual({});
  });

  it('keeps everything in the one storage area it is given', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    expect(Object.keys(kv.data)).toEqual(['setup']);
  });
});

describe('delete all my data', () => {
  it('"Delete all my data" also deletes the popup scan\'s resume and added keywords', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await kv.set(SCAN_KEYS.resume, { name: 'resume.pdf', text: 'Maria Lopez, RN' });
    await kv.set(SCAN_KEYS.adds, [{ kw: 'Epic', where: 'skills' }]);
    await deleteAllData(kv);
    expect(kv.data).toEqual({});
  });
});

describe('tailored resume, in the browser', () => {
  it('is one page of real text, every line from her own resume', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const config = (await getConfig(kv))!;
    await refreshFeed(kv, config, http(boardFetch()));
    const r = await tailorJob(kv, config, 'index:dh-101');
    expect(r.violations).toEqual([]);
    expect(r).toMatchObject({ ok: true, pages: 1 });
    const pdf = await PDFDocument.load(r.pdf!);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe('Maria Lopez - Resume');
    const bullets = r.resume.experience.flatMap((e) => e.bullets.map((b) => b.text));
    const master = config.master.experience.flatMap((e) => e.bullets.map((b) => b.text));
    expect(bullets.every((b) => master.includes(b))).toBe(true);
    // Her nursing roles are her main line of work: all their bullets fit on the page, not one each.
    expect(r.resume.experience.map((e) => e.bullets.length)).toEqual([3, 2]);
  });

  it('trims to one page when the resume is long, and never invents a line', async () => {
    const kv = memoryKV();
    const setup = await nurseSetup();
    const long = 'Coordinated care plans with physicians, pharmacists and case managers for complex patients across the unit';
    setup.master.experience = setup.master.experience.map((e) => ({ ...e, bullets: Array.from({ length: 9 }, (_, i) => ({ id: `${e.id}-b${i}`, text: `${long} (${i + 1})` })) }));
    setup.master.experience.push(...Array.from({ length: 4 }, (_, i) => ({ ...setup.master.experience[0]!, id: `extra-${i}`, company: `Hospital ${i}` })));
    await saveSetup(kv, setup);
    const config = (await getConfig(kv))!;
    await refreshFeed(kv, config, http(boardFetch()));
    expect((await renderResumePdf((await import('@applypilot/core/tailoring/validator.ts')).fromMaster(config.master))).pages).toBeGreaterThan(1);
    const r = await tailorJob(kv, config, 'index:dh-101');
    expect(r).toMatchObject({ ok: true, pages: 1, violations: [] });
  });

  it('draws characters the PDF fonts lack as plain text instead of failing', async () => {
    const kv = memoryKV();
    const setup = await nurseSetup();
    setup.master.summaries = [{ id: 's', approved: true, text: 'Nurse → leader ≥ 4 years, café 日本 emoji ✅' }];
    await saveSetup(kv, setup);
    const { fromMaster } = await import('@applypilot/core/tailoring/validator.ts');
    const r = await renderResumePdf(fromMaster((await getConfig(kv))!.master));
    expect(r.pages).toBe(1);
  });
});

describe('applications', () => {
  it('records "I applied" once, and never twice', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()));
    const app = await markApplied(kv, 'index:dh-101', new Date('2026-12-08T15:00:00Z'));
    expect(app).toMatchObject({ company: 'Denver Health', status: 'applied', url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101' });
    await expect(markApplied(kv, 'index:dh-101')).rejects.toThrow(/Already/);
    expect(Object.values(await getApplications(kv)).map((a) => a.history.length)).toEqual([1]);
    expect((await getJobs(kv))['index:dh-101']!.status).toBe('applied');
  });
});
