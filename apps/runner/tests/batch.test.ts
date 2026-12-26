import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { createApprovalToken, publicKeyText } from '@applypilot/core/apply/approval.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';
import { writeToken } from '../src/approvals.ts';
import { runBatch, type BatchJob, type BatchOptions } from '../src/batch.ts';
import { launchBrowser } from '../src/browser.ts';
import { readJobs } from '../src/cli.ts';
import { FileLedger } from '../src/ledger-file.ts';
import { loadProfile } from '../src/profile.ts';

// Batches against local mock forms only. The approver key is made here; real runs trust only its public key.
const approver = (await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const trustedKeys = [await publicKeyText(approver.publicKey)];
const base = loadProfile('example');
const config: BotConfig = structuredClone(base);
(config.answers as Record<string, unknown>)['consent'] = { data_processing: true };
const form = (name: string, id: string) => `${pathToFileURL(resolve('tests/fixtures/forms', name)).href}?gh_jid=${id}`;

describe('runBatch', () => {
  let browser: Browser;
  let out: string;
  let resumePath: string;
  let jobs: BatchJob[];
  beforeAll(async () => {
    browser = await launchBrowser();
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), 'batch-'));
    resumePath = join(out, 'resume.pdf');
    writeFileSync(resumePath, '%PDF-1.4\n% test\n');
    jobs = [
      { id: '1', company: 'Acme', title: 'QA Engineer', applyUrl: form('greenhouse.html', '1'), resumePath },
      { id: '2', company: 'Beta', title: 'QA Analyst', applyUrl: form('greenhouse.html', '2'), resumePath },
    ];
  });

  const run = (o: Partial<BatchOptions> = {}) =>
    runBatch({ config, browser, mode: 'dry', jobs, outRoot: out, sleep: async () => {}, approvalsDir: join(out, 'approvals'), trustedKeys, ...o });
  const real = (o: Partial<BatchOptions> = {}) => run({ mode: 'real', ...o });
  /** The approver's step: sign every finished dry run (or only some jobs). */
  const approveReady = async (onlyJobs?: string[]) => {
    for (const e of new FileLedger(join(out, 'ledger', 'example')).all()) {
      if (e.state === 'ready' && e.valuesHash && (!onlyJobs || onlyJobs.includes(e.jobKey))) {
        writeToken(join(out, 'approvals'), e.applicationId, await createApprovalToken(approver.privateKey, { applicationId: e.applicationId, valuesHash: e.valuesHash, ttlHours: 1 }));
      }
    }
  };
  const submittedPages: string[] = [];
  const watching = {
    newPage: async () => {
      const page = await browser.newPage();
      page.on('close', () => {});
      page.on('domcontentloaded', () => {});
      const close = page.close.bind(page);
      page.close = async (...args: Parameters<typeof page.close>) => {
        if (await page.evaluate(() => document.body.dataset['submitted'] === 'true').catch(() => false)) submittedPages.push(page.url());
        return close(...args);
      };
      return page;
    },
  } as unknown as Browser;

  it('submits nothing without approval: no dry run, no token, or no trusted key; forms are not even opened', async () => {
    let opened = 0;
    const counting = { newPage: async () => (opened++, browser.newPage()) } as unknown as Browser;
    const r = await real({ browser: counting });
    expect(r.map((a) => a.outcome)).toEqual(['awaiting_approval', 'awaiting_approval']);
    expect(r[0]!.reason).toMatch(/no finished dry run/i);
    await run();
    expect((await real({ browser: counting })).map((a) => a.reason)).toEqual([expect.stringMatching(/no approval token/i), expect.stringMatching(/no approval token/i)]);
    await approveReady();
    expect((await real({ browser: counting, trustedKeys: [] })).map((a) => a.reason)).toEqual([expect.stringMatching(/no approver key/i), expect.stringMatching(/no approver key/i)]);
    expect(opened).toBe(0);
  }, 120_000);

  it('approving one application submits that one only, once', async () => {
    await run();
    await approveReady(['2']);
    submittedPages.length = 0;
    const r = await real({ browser: watching });
    expect(r.map((a) => [a.jobId, a.outcome])).toEqual([['1', 'awaiting_approval'], ['2', 'submitted']]);
    expect(submittedPages).toHaveLength(1);
    // Never twice: the next run skips it, in either mode, even when asked to refill.
    expect((await real({ refill: true })).find((a) => a.jobId === '2')).toMatchObject({ outcome: 'skipped', reason: expect.stringMatching(/already applied/i) });
    expect((await run({ refill: true })).find((a) => a.jobId === '2')?.outcome).toBe('skipped');
  }, 120_000);

  it('a rerun after a crash picks up where it stopped, and each batch logs one row per job', async () => {
    expect((await run({ limit: 1, batchId: 'b1' })).map((a) => [a.jobId, a.outcome])).toEqual([['1', 'ready']]);
    const rerun = await run({ batchId: 'b2' });
    expect(rerun.map((a) => [a.jobId, a.outcome])).toEqual([['1', 'skipped'], ['2', 'ready']]);
    expect(rerun[0]!.reason).toMatch(/already filled/i);
    const dir = join(out, 'runs', 'example', 'b2');
    const rows = readFileSync(join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ outcome: 'ready', mode: 'dry', evidence: { screenshot: expect.stringMatching(/\.png$/), valuesFile: expect.stringMatching(/\.json$/), valuesHash: expect.any(String) } });
    expect(rows[1].fields).toContainEqual(expect.objectContaining({ key: 'work_authorization', value: 'Yes', why: expect.stringMatching(/answers/) }));
    expect(readFileSync(join(dir, 'log.csv'), 'utf8')).toMatch(/"ready"/);
    expect(readFileSync(join(dir, 'summary.txt'), 'utf8')).toMatch(/^2 jobs: 1 ready for approval/);
  }, 120_000);

  it('a run that died right after pressing submit is never submitted again', async () => {
    await run();
    await approveReady();
    const ledger = new FileLedger(join(out, 'ledger', 'example'));
    const entry = ledger.all().find((e) => e.jobKey === '1')!;
    await ledger.put({ ...entry, state: 'submitting', tokenNonce: 'x' }); // the crash
    const r = await real();
    expect(r.find((a) => a.jobId === '1')).toMatchObject({ outcome: 'skipped', reason: expect.stringMatching(/may have been sent/) });
  }, 120_000);

  it('values that changed after approval are not sent, and the next dry run fills the form again for review', async () => {
    await run({ jobs: [jobs[0]!] });
    await approveReady();
    const changed: BotConfig = structuredClone(config);
    changed.profile.contact.phone = '(555) 010-0199';
    const r = await real({ jobs: [jobs[0]!], config: changed });
    expect(r[0]).toMatchObject({ outcome: 'awaiting_approval', reason: expect.stringMatching(/values changed/i) });
    expect((await run({ jobs: [jobs[0]!], config: changed }))[0]!.outcome).toBe('ready'); // refilled, not "already filled"
  }, 120_000);

  it('does not open account-wall systems like Workday, and says why', async () => {
    let opened = 0;
    const counting = { newPage: async () => (opened++, browser.newPage()) } as unknown as Browser;
    const wd = { ...jobs[0]!, applyUrl: 'https://acme.wd1.myworkdayjobs.com/en-US/External/job/Dallas/QA-Engineer_R1' };
    const r = await run({ browser: counting, jobs: [wd, jobs[1]!] });
    expect(r.map((a) => a.outcome)).toEqual(['blocked', 'ready']);
    expect(r[0]!.reason).toMatch(/Workday needs a candidate account/);
    expect(opened).toBe(1);
  }, 120_000);

  it('in apply mode --limit counts only forms opened, so unapproved jobs still get a row', async () => {
    await run();
    await approveReady(['1']);
    const stops: string[] = [];
    const r = await real({ limit: 1, jobs: [jobs[1]!, jobs[0]!], onStop: (w) => stops.push(w) });
    expect(r.map((a) => [a.jobId, a.outcome])).toEqual([['2', 'awaiting_approval'], ['1', 'submitted']]);
    expect(stops).toEqual([]);
  }, 120_000);

  it('a cover letter sign-off is trimmed, but a paragraph starting "Best practices" is kept', () => {
    const file = join(out, 'jobs.json');
    writeFileSync(join(out, 'letter.txt'), 'Dear Acme Hiring Team,\n\nFirst.\n\nBest practices matter to me.\n\nBest regards,\nJordan Example\njordan@example.com');
    writeFileSync(file, JSON.stringify([{ id: 1, company: 'A', title: 'B', url: 'https://x.co/1', resume: 'resume.pdf', coverLetter: 'letter.txt' }]));
    expect(readJobs(file)[0]!.coverLetter!.body).toBe('First.\n\nBest practices matter to me.');
  });

  it('keeps going when one job crashes the browser', async () => {
    let calls = 0;
    const flaky = {
      newPage: async () => {
        if (calls++ === 0) throw new Error('Target page, context or browser has been closed');
        return browser.newPage();
      },
    } as unknown as Browser;
    expect((await run({ browser: flaky })).map((a) => a.outcome)).toEqual(['error', 'ready']);
  }, 120_000);

  it('stops at the daily submission cap', async () => {
    await run();
    await approveReady();
    const capped: BotConfig = structuredClone(config);
    capped.rules.apply.max_auto_submissions_per_day = 1;
    const stops: string[] = [];
    expect((await real({ config: capped, onStop: (w) => stops.push(w) })).map((a) => a.outcome)).toEqual(['submitted']);
    expect(stops).toEqual([expect.stringMatching(/daily limit of 1/)]);
  }, 120_000);

  it('stops sending after a site calls one spam, and never tries that one again', async () => {
    jobs[0]!.applyUrl = form('refused-as-spam.html', '1');
    await run();
    await approveReady();
    const stops: string[] = [];
    expect((await real({ onStop: (w) => stops.push(w) })).map((a) => a.outcome)).toEqual(['refused']);
    expect(stops).toEqual([expect.stringMatching(/possible spam/)]);
    expect((await run({ refill: true, jobs: [jobs[0]!] }))[0]).toMatchObject({ outcome: 'skipped', reason: expect.stringMatching(/^Not sent: .*yourself/) });
  }, 120_000);

  it('a managed profile without the person’s recorded permission gets dry runs only', async () => {
    const managed: BotConfig = structuredClone(config);
    managed.profile.managed_by = 'Kevin Tran';
    delete (managed.profile as { authorization?: unknown }).authorization;
    await expect(real({ config: managed })).rejects.toThrow(/permission/);
    expect((await run({ config: managed })).map((a) => a.outcome)).toEqual(['ready', 'ready']);
  }, 120_000);

  it('reads jobs.json with paths relative to it', () => {
    const file = join(out, 'jobs.json');
    writeFileSync(join(out, 'letter.txt'), 'Dear Acme Hiring Team,\n\nBody line.\n\nSincerely,\nJordan');
    writeFileSync(file, JSON.stringify([{ id: 7, company: 'Acme', title: 'QA', url: 'https://jobs.lever.co/acme/1', resume: 'resume.pdf', coverLetter: 'letter.txt' }]));
    expect(readJobs(file)).toEqual([
      { id: '7', company: 'Acme', title: 'QA', applyUrl: 'https://jobs.lever.co/acme/1', resumePath, coverLetter: { text: expect.stringContaining('Body line.'), body: 'Body line.', path: null } },
    ]);
    writeFileSync(file, JSON.stringify([{ id: 1, company: 'A', title: 'B', url: 'https://x.co/1', resume: 'missing.pdf' }]));
    expect(() => readJobs(file)).toThrow(/Resume not found/);
  });
});
