import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ownerOnly } from './owner-only.ts';
import { approverDir } from './approvals.ts';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { launchBrowser } from './browser.ts';
import { runBatch, type BatchJob } from './batch.ts';
import { loadProfile } from './profile.ts';

const USAGE = `ApplyPilot runner: fills company application forms on this computer.

  node src/cli.ts dry-run --profile <folder or name> --jobs <jobs.json> [--limit N] [--refill] [--headed]
      Fills each form and stops before submit (and blocks any data the page tries to send). Saves a
      screenshot and the exact values per form, and one log row per job in ~/.applypilot/data/runs/<profile>/<batch>/ (or --out).
      A rerun skips forms already filled (so a crashed batch picks up where it stopped); --refill redoes them.

  node src/cli.ts apply --profile <folder or name> --jobs <jobs.json> [--limit N] [--headed]
      Submits ONLY forms you approved with  node src/approve-cli.ts <batch folder>  (your passphrase, your
      terminal), and only if the form fills exactly the values you approved. Everything else stops as APPROVE.

jobs.json: [{ "id": "1", "company": "Acme", "title": "QA Analyst", "url": "https://...", "resume": "acme.pdf",
              "coverLetter": "acme-letter.txt" (optional, text built from the resume) }]
Paths in jobs.json are relative to that file.`;

const JobsSchema = z.array(
  z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    company: z.string().min(1),
    title: z.string().min(1),
    url: z.string().url(),
    resume: z.string().min(1),
    coverLetter: z.string().optional(),
  }),
);

export function readJobs(file: string): BatchJob[] {
  const base = dirname(resolve(file));
  return JobsSchema.parse(JSON.parse(readFileSync(file, 'utf8'))).map((j) => {
    const resumePath = resolve(base, j.resume);
    if (!existsSync(resumePath)) throw new Error(`Resume not found for job ${j.id}: ${resumePath}`);
    const letter = j.coverLetter ? readFileSync(resolve(base, j.coverLetter), 'utf8').trim() : undefined;
    return {
      id: j.id,
      company: j.company,
      title: j.title,
      applyUrl: j.url,
      resumePath,
      ...(letter ? { coverLetter: { text: letter, body: letter.replace(/^Dear[^\n]*\n+/, '').replace(/\n+(Sincerely|Best( regards| wishes)?|Kind regards|Regards|Thank you),?[ \t]*(\n[^\n]*){0,3}\s*$/, '').trim(), path: null } } : {}),
    };
  });
}

async function main(): Promise<void> {
  ownerOnly();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      profile: { type: 'string' },
      jobs: { type: 'string' },
      limit: { type: 'string' },
      refill: { type: 'boolean', default: false },
      headed: { type: 'boolean', default: false },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const command = positionals[0];
  if (values.help || (command !== 'dry-run' && command !== 'apply')) return void console.log(USAGE);
  if (!values.profile || !values.jobs) throw new Error('--profile and --jobs are required');
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new Error('--limit must be a positive whole number');
  const mode = command === 'apply' ? 'real' : 'dry';
  const config = loadProfile(values.profile);
  const jobs = readJobs(values.jobs);
  if (mode === 'real') console.log('APPLY: only forms with your approval are submitted. Others stop as APPROVE.\n');

  const icon: Record<string, string> = { ready: 'READY  ', awaiting_approval: 'APPROVE', submitted: 'APPLIED', unconfirmed: 'SENT?  ', refused: 'REFUSED', needs_review: 'REVIEW ', blocked: 'BLOCKED', closed: 'CLOSED ', no_form: 'NO FORM', error: 'ERROR  ', skipped: 'SKIPPED' };
  const browser = await launchBrowser({ headless: !values.headed });
  try {
    const results = await runBatch({
      config,
      browser,
      mode,
      jobs,
      // One ledger per computer whatever folder this runs from, so "never twice" can't be lost by changing folders.
      outRoot: resolve(values.out ?? join(approverDir(), 'data')),
      onStop: (why) => console.log(`\nStopped early: ${why}`),
      limit,
      refill: values.refill,
      onJob: (r) => {
        console.log(`${icon[r.outcome] ?? r.outcome} ${r.company.padEnd(22).slice(0, 22)} ${r.title.padEnd(40).slice(0, 40)} ${r.answers.length} filled`);
        if (r.reason) console.log(`        ${r.reason}`);
        for (const u of r.unanswered) console.log(`        ? ${u.label} (${u.reason})`);
      },
    });
    if (!results[0]) return void console.log('No jobs to run.');
    console.log(`\nLog: ${results[0].logDir}`);
    const ready = results.filter((r) => r.outcome === 'ready').length;
    if (mode === 'dry') {
      console.log(`Dry run: ${ready} ready for your approval. Nothing was submitted.`);
      if (ready) console.log(`Review and approve: node src/approve-cli.ts ${results[0].logDir}`);
    } else {
      console.log(`${results.filter((r) => r.outcome === 'submitted' || r.outcome === 'unconfirmed').length} submitted.`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main().catch((err: Error) => {
    console.error(err.message);
    process.exit(1);
  });
}
