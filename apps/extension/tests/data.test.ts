import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { refreshFeed, setJobStatus, sortedJobs } from '../src/feed.ts';
import { tailorJob } from '../src/tailor.ts';
import { renderResumePdf } from '../src/resume-pdf.ts';
import { listApplications, markApplied, setApplicationStatus } from '../src/applications.ts';
import { deleteAllData, getJobs, memoryKV, SCAN_KEYS } from '../src/store.ts';
import { boardFetch, NURSE_SITE_JOBS, nurseSetup } from './helpers.ts';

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

describe('job feed', () => {
  it('keeps her titles in her area, scores them, and drops the rest', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const r = await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()), new Date('2026-12-08T12:00:00Z'));
    expect(r).toMatchObject({ newJobs: 2, errors: [] });
    // What it looked at, so an empty result can explain itself: 4 postings, 1 other title, 1 outside her area.
    expect(r.stats).toEqual({ companies: 0, postings: 4, otherTitles: 1, otherPlaces: 1 });
    const jobs = sortedJobs(await getJobs(kv));
    expect(jobs.map((j) => j.title)).toEqual(['Registered Nurse - Telemetry', 'Registered Nurse - Medical Surgical']); // Seattle and software dropped
    const tele = jobs[0]!;
    expect(tele.ranking.score).toBeGreaterThanOrEqual(80);
    expect(tele.ranking.reasons.join(' ')).toMatch(/acls/i);
    expect(tele.applyUrl).toBe('https://job-boards.greenhouse.io/denverhealth/jobs/101');
  });

  it('a second refresh keeps status, and a job gone from the shared list is closed', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const config = (await getConfig(kv))!;
    await refreshFeed(kv, config, http(boardFetch()));
    await setJobStatus(kv, 'index:dh-102', 'dismissed');
    const r = await refreshFeed(kv, config, http(boardFetch(NURSE_SITE_JOBS.filter((j) => j.job.id !== 'dh-101'))));
    expect(r).toMatchObject({ newJobs: 0, kept: 0, closed: 1 });
    const jobs = await getJobs(kv);
    expect(jobs['index:dh-101']!.status).toBe('closed');
    expect(jobs['index:dh-102']!.status).toBe('dismissed');
  });

  it('reads only the ApplyPilot site, never a company board, even for a legacy saved setup with companies', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup([
      { name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' },
      { name: 'Front Range Clinics', ats: 'lever', board: 'frontrangeclinics' },
      { name: 'Somewhere Else', ats: 'ashby', board: 'somewhereelse' },
    ]));
    const f = boardFetch();
    const r = await refreshFeed(kv, (await getConfig(kv))!, http(f));
    expect(r).toMatchObject({ newJobs: 2, errors: [] });
    expect(f.calls.length).toBeGreaterThan(0);
    expect(f.calls.every((u) => new URL(u).host === 'applypilot.kevinvtran.dev')).toBe(true);
  });
});

describe('job feed: the person\'s own actions always win', () => {
  /** A board fetch that waits until the test lets it go, so the test can act mid-refresh. */
  const gated = () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const inner = boardFetch();
    const f = (async (u: string | URL | Request) => {
      await gate;
      return inner(u);
    }) as typeof fetch;
    return { f, open };
  };

  it('a dismissal or "I applied" made during a refresh is kept', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const config = (await getConfig(kv))!;
    await refreshFeed(kv, config, http(boardFetch()));
    const g = gated();
    const running = refreshFeed(kv, config, http(g.f));
    await setJobStatus(kv, 'index:dh-102', 'dismissed');
    await markApplied(kv, 'index:dh-101');
    g.open();
    await running;
    const jobs = await getJobs(kv);
    expect(jobs['index:dh-102']!.status).toBe('dismissed');
    expect(jobs['index:dh-101']!.status).toBe('applied');
  });

  it('"Delete all my data" during a refresh stays deleted', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const g = gated();
    const running = refreshFeed(kv, (await getConfig(kv))!, http(g.f));
    for (const k of Object.keys(kv.data)) await kv.remove(k);
    g.open();
    await running;
    expect(kv.data).toEqual({});
  });

  it('"Delete all my data" also deletes the popup scan\'s resume and added keywords', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await kv.set(SCAN_KEYS.resume, { name: 'resume.pdf', text: 'Maria Lopez, RN' });
    await kv.set(SCAN_KEYS.adds, [{ kw: 'Epic', where: 'skills' }]);
    await deleteAllData(kv);
    expect(kv.data).toEqual({});
  });

  it('when the shared list cannot be read, her jobs are left alone and the error is reported', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const config = (await getConfig(kv))!;
    await refreshFeed(kv, config, http(boardFetch()));
    const down = (async () => new Response('busy', { status: 503 })) as unknown as typeof fetch;
    await refreshFeed(kv, config, new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: down, sleep: async () => {}, retries: 0 }));
    expect((await getJobs(kv))['index:dh-101']!.status).toBe('new');
    const gone = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    const r = await refreshFeed(kv, config, http(gone));
    expect(r.closed).toBe(0);
    expect(r.errors.map((e) => e.company)).toEqual(['the shared job list']);
    expect((await getJobs(kv))['index:dh-101']!.status).toBe('new');
  });

  it('after she changes her titles, jobs that no longer match are dropped', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()));
    const s = await nurseSetup();
    s.targets.titles = ['Charge Nurse Telemetry'];
    await saveSetup(kv, s);
    await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()));
    expect(Object.keys(await getJobs(kv))).toEqual([]);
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
  it('records "I applied" once, tracks status, and never twice', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()));
    const app = await markApplied(kv, 'index:dh-101', new Date('2026-12-08T15:00:00Z'));
    expect(app).toMatchObject({ company: 'Denver Health', status: 'applied', url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101' });
    await expect(markApplied(kv, 'index:dh-101')).rejects.toThrow(/Already/);
    await setApplicationStatus(kv, 'index:dh-101', 'interview');
    const [a] = await listApplications(kv);
    expect(a!.history.map((h) => h.status)).toEqual(['applied', 'interview']);
    expect((await getJobs(kv))['index:dh-101']!.status).toBe('applied');
    await expect(setJobStatus(kv, 'index:dh-101', 'dismissed')).rejects.toThrow(/already applied/);
  });
});
