import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Browser } from 'playwright';
import { startProductApp, type ProductApp } from '../../src/product/app.ts';
import { client, mappedBrowser, nurseFetch, nurseSetup, startMockForms, waitForRun } from './helpers.ts';

/**
 * A nurse who has never met the developer sets up ApplyPilot from a Word resume, adds an employer,
 * finds and reviews jobs, does a practice run, and only then is allowed to send. Everything runs
 * against local fakes: no request leaves this computer and no real application is ever sent.
 */
describe('ApplyPilot for a registered nurse (any field, no help)', () => {
  let root: string;
  let app: ProductApp;
  let api: ReturnType<typeof client>;
  let forms: Awaited<ReturnType<typeof startMockForms>>;
  let browser: Browser;
  let assistBrowser: Browser | undefined;
  const fetchImpl = nurseFetch();

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'applypilot-'));
    forms = await startMockForms();
    app = await startProductApp({
      root,
      fetchImpl,
      minIntervalMs: 0,
      pacingSeconds: [0, 0],
      // Each run gets a fresh browser, as in the app; it maps the ATS host to the local mock forms.
      launchBrowser: async () => (browser = await mappedBrowser(forms.port)),
      // Assist opens a browser the person works in; here a headless one the test drives as the person.
      launchAssist: async () => {
        assistBrowser = await mappedBrowser(forms.port);
        return assistBrowser.newContext();
      },
    });
    api = client(app.url);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await browser?.close().catch(() => {});
    await assistBrowser?.close().catch(() => {});
    forms?.server.close();
  });

  let draft: { master: Record<string, unknown> & { summaries: unknown[]; experience: Array<Record<string, unknown>>; skills: Array<{ items: string[] }> }; suggest: { titles: string[] } };

  it('starts in setup mode: nothing works until the person has a profile', async () => {
    expect((await api.get('/api/summary')).body).toEqual({ needsSetup: true });
    expect((await api.get('/api/app')).body).toMatchObject({ needsSetup: true });
    expect((await api.post('/api/run', { action: 'search' })).status).toBe(409);
    expect((await api.get('/api/jobs')).status).toBe(409);
  });

  it('reads a Word (.docx) resume into a draft, word for word', async () => {
    const docx = readFileSync('tests/fixtures/resumes/maria-lopez-rn.docx').toString('base64');
    const res = await api.post('/api/people/draft', { docxBase64: docx });
    expect(res.status).toBe(200);
    draft = res.body;
    expect(res.body.name).toBe('Maria Lopez');
    expect(res.body.email).toBe('maria.lopez@example.com');
    expect(res.body.master.experience.map((e: { title: string }) => e.title)).toEqual(['Registered Nurse, Telemetry', 'Registered Nurse, Medical-Surgical']);
    expect(JSON.stringify(res.body.master.skills)).toContain('Epic EHR');
    expect(res.body.suggest.titles[0]).toMatch(/Registered Nurse/);
  });

  it('rejects a file that is not really a Word document', async () => {
    const res = await api.post('/api/people/draft', { docxBase64: Buffer.from('hello').toString('base64') });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not a Word/);
  });

  it('finds a company job board from just its name', async () => {
    const res = await api.post('/api/employers/lookup', { names: ['Denver Health', 'Nowhere Clinic Group'] });
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ employer: { name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' } });
    expect(res.body[1]).toMatchObject({ employer: null, note: expect.stringMatching(/No public job board/) });
  });

  it('creates her own profile: matched on her titles, not the QA rules, and no manager', async () => {
    const res = await api.post('/api/setup', nurseSetup(draft));
    expect(res.status).toBe(200);
    const profile = parse(readFileSync(join(root, 'profiles', 'me', 'profile.yaml'), 'utf8'));
    const targets = parse(readFileSync(join(root, 'profiles', 'me', 'targets.yaml'), 'utf8'));
    expect(profile.managed_by).toBeUndefined();
    expect(profile.current_location.timezone).toBe('America/Denver');
    expect(targets.role_family).toBe('custom');
    expect(targets.employers).toEqual([{ name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' }]);
    const state = (await api.get('/api/app')).body;
    expect(state).toMatchObject({ needsSetup: false, name: 'Maria Lopez', practiceRunDone: false, qaPreset: false });
    expect(state.applyBlockers.join(' ')).toMatch(/practice run/);
    // Setting up twice is refused rather than overwriting.
    expect((await api.post('/api/setup', nurseSetup(draft))).status).toBe(409);
  });

  it('keeps data on this computer only: files are private to the user', async () => {
    for (const f of ['profile.yaml', 'answers.yaml', 'master-resume.yaml']) {
      expect(statSync(join(root, 'profiles', 'me', f)).mode & 0o777).toBe(0o600);
    }
  });

  it('finds, scores and builds resumes from the Find jobs button', async () => {
    const start = await api.post('/api/run', { action: 'search' });
    expect(start.status).toBe(202);
    expect((await api.post('/api/run', { action: 'search' })).status).toBe(409); // one run at a time
    const done = await waitForRun(api);
    expect(done.error).toBeNull();
    // The software job doesn't match her titles, so discovery never stores it.
    expect(done.result).toMatch(/^2 new jobs found · 2 matches · 2 resumes ready$/);
    const jobs = (await api.get('/api/jobs')).body as Array<{ title: string; score: number | null; decision: string | null }>;
    const by = (t: string) => jobs.find((j) => j.title.startsWith(t))!;
    expect(jobs.some((j) => /Software/.test(j.title))).toBe(false);
    expect(by('Registered Nurse - Telemetry').score!).toBeGreaterThanOrEqual(60);
    expect(by('Registered Nurse - Medical Surgical').score!).toBeGreaterThanOrEqual(60);
    // No request went anywhere but the fake board.
    expect(fetchImpl.calls.every((u) => u.startsWith('https://boards-api.greenhouse.io/') || u.startsWith('https://api.lever.co/') || u.startsWith('https://api.ashbyhq.com/'))).toBe(true);
  }, 180_000);

  it('refuses real applications before a practice run has been looked over', async () => {
    const res = await api.post('/api/run', { action: 'apply' });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/practice run/);
    expect((await api.post('/api/run/reviewed')).status).toBe(409); // nothing to look over yet
  });

  it('practice run fills the approved forms and sends nothing', async () => {
    const jobs = (await api.get('/api/jobs')).body as Array<{ id: number; title: string }>;
    for (const j of jobs.filter((x) => x.title.startsWith('Registered Nurse'))) {
      expect((await api.post(`/api/jobs/${j.id}/review`, { action: 'approve' })).status).toBe(200);
    }
    expect((await api.post('/api/run', { action: 'dry-run' })).status).toBe(202);
    const done = await waitForRun(api);
    expect(done.error).toBeNull();
    expect(done.result).toMatch(/Practice run: 1 forms filled completely \(nothing sent\) · 1 need you/);
    expect(forms.submitted()).toEqual([]);
    const db = app.db;
    expect((db.prepare(`SELECT COUNT(*) AS n FROM applications`).get() as { n: number }).n).toBe(0);
  }, 180_000);

  it('after she confirms the practice run, real sending is allowed (and still only to approved jobs)', async () => {
    const ok = await api.post('/api/run/reviewed');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ practiceRunReviewed: true, applyBlockers: [] });
  });

  it('Send applications submits only the complete, approved form, and records it', async () => {
    expect((await api.post('/api/run', { action: 'apply' })).status).toBe(202);
    const done = await waitForRun(api);
    expect(done.error).toBeNull();
    // Telemetry: complete form, sent. Med-surg: a question only she can answer, so it waits for her.
    expect(done.result).toBe('1 applications sent · 1 need you');
    const apps = (await api.get('/api/applications')).body as unknown[];
    expect(apps).toHaveLength(1);
  }, 180_000);

  it('assist: opens the form that needs her, she answers and submits, and it is recorded once', async () => {
    const jobs = (await api.get('/api/jobs')).body as Array<{ id: number; title: string }>;
    const medSurg = jobs.find((j) => j.title === 'Registered Nurse - Medical Surgical')!;
    expect((await api.post('/api/run', { action: 'assist', jobId: medSurg.id })).status).toBe(202);
    // Wait until the form is open and filled, then do what the app tells her to.
    let st = (await api.get('/api/run')).body;
    for (let i = 0; i < 200 && !st.assist; i++) {
      await new Promise((r) => setTimeout(r, 100));
      st = (await api.get('/api/run')).body;
    }
    expect(st.assist.youNeedTo.join(' | ')).toMatch(/Answer: Describe a bug you found recently.*Answer: Years of experience.*Submit/);
    const page = assistBrowser!.contexts()[0]!.pages().at(-1)!;
    expect(await page.inputValue('#fn')).toBe('Maria'); // the app filled what it knew
    await page.fill('#bug', 'A pump alarm setting that reset after a shift change; reported it to biomed.');
    await page.fill('#yrs', '4');
    await page.click('button[type=submit], input[type=submit]');
    const done = await waitForRun(api);
    expect(done.result).toMatch(/^Recorded as applied \(confirmation: "Thank you for applying!"\)/);
    const apps = (await api.get('/api/applications')).body as unknown[];
    expect(apps).toHaveLength(2);
    // Never twice: the same job can't be opened again.
    expect((await api.post('/api/run', { action: 'assist', jobId: medSurg.id })).status).toBe(409);
  }, 120_000);

  it('settings: a Google Jobs key is checked and stored only in her settings file', async () => {
    expect((await api.post('/api/settings', { serpApiKey: 'not a key!' })).status).toBe(400);
    const res = await api.post('/api/settings', { serpApiKey: 'a'.repeat(64) });
    expect(res.body.hasGoogleKey).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('a'.repeat(64)); // the key itself never goes back to the page
    expect(JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')).serpApiKey).toBe('a'.repeat(64));
    expect((await api.post('/api/settings', { serpApiKey: null })).body.hasGoogleKey).toBe(false);
  });

  it('companies can be changed later without editing files', async () => {
    const res = await api.post('/api/employers', { employers: [{ name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' }, { name: 'Acme Clinics', ats: 'lever', board: 'acmeclinics' }] });
    expect(res.status).toBe(200);
    expect(res.body.employers.map((e: { name: string }) => e.name)).toEqual(['Denver Health', 'Acme Clinics']);
    expect((await api.post('/api/employers', { employers: [{ name: 'x', ats: 'workday', board: '../../etc' }] })).status).toBe(400);
  });

  it('nothing personal was written outside her app folder', () => {
    expect(existsSync(join(root, 'data', 'app.db'))).toBe(true);
    expect(existsSync(join(process.cwd(), 'profiles', 'me'))).toBe(false);
  });
});
