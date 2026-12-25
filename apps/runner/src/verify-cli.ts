import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { applicationId } from '@applypilot/core/apply/application-id.ts';
import { whyFor } from '@applypilot/core/apply/run-log.ts';
import { ownerOnly } from './owner-only.ts';
import { launchBrowser } from './browser.ts';
import { applyToForm, type ApplyResult } from './engine.ts';
import { applicantOf, loadProfile } from './profile.ts';

/**
 * Dry-run evidence for application forms: fills each form, stops before submit (dry mode never clicks it and
 * blocks every request that sends data once filling starts), and saves a full-page screenshot, values.json and
 * a report.md that lists every field, the value entered and where it came from.
 *
 *   node src/verify-cli.ts --profile example tests/fixtures/forms/greenhouse.html tests/fixtures/forms/lever.html
 *   node src/verify-cli.ts --profile example --all-fixtures
 *
 * Only local files and localhost unless --live is passed. --live is for Kevin to run on his own computer, on a
 * page he chose, after saying so; it is still a dry run.
 */

const LOCAL = /^(file:|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/i;
const FIXTURES = ['greenhouse.html', 'greenhouse-remix.html', 'lever.html', 'ashby-eeo.html', 'workday.html', 'cover-letter.html', 'unknown-question.html'];

const toUrl = (x: string) => (/^[a-z][a-z0-9+.-]+:/i.test(x) ? x : pathToFileURL(resolve(x)).href);

function report(rows: Array<{ url: string; appId: string; r: ApplyResult }>): string {
  const out = ['# Dry-run evidence', '', `${rows.length} form(s). Nothing was submitted: dry runs never press submit and block outgoing form data.`, ''];
  for (const { url, appId, r } of rows) {
    out.push(`## ${url}`, '', `- Result: **${r.outcome}**${r.reason ? `: ${r.reason}` : ''}`, `- Application id: \`${appId}\``);
    out.push(`- Screenshot: ${r.screenshot ?? '(none)'}`, `- Values file: ${r.valuesFile ?? '(none)'}`, `- Values hash: \`${r.valuesHash ?? '-'}\``, '');
    if (r.answers.length) {
      out.push('| Field | Required | Value entered | Why |', '|---|---|---|---|');
      for (const a of r.answers) out.push(`| ${a.label.replace(/\|/g, '\\|')} | ${a.required ? 'yes' : ''} | ${a.value.replace(/\n/g, ' ').replace(/\|/g, '\\|').slice(0, 160)} | ${whyFor(a.key)} |`);
      out.push('');
    }
    if (r.unanswered.length) {
      out.push('Left for the person (never guessed):', '');
      for (const u of r.unanswered) out.push(`- ${u.label}: ${u.reason}`);
      out.push('');
    }
    for (const t of r.tone ?? []) out.push(`- Wording note: ${t}`);
  }
  return `${out.join('\n')}\n`;
}

async function main(): Promise<void> {
  ownerOnly();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      profile: { type: 'string', default: 'example' },
      out: { type: 'string' },
      live: { type: 'boolean', default: false },
      'all-fixtures': { type: 'boolean', default: false },
      headed: { type: 'boolean', default: false },
      resume: { type: 'string' },
    },
  });
  const targets = [...positionals, ...(values['all-fixtures'] ? FIXTURES.map((f) => join('tests', 'fixtures', 'forms', f)) : [])].map(toUrl);
  if (!targets.length) throw new Error('Give form files or URLs, or --all-fixtures');
  const remote = targets.filter((u) => !LOCAL.test(u));
  if (remote.length && !values.live) {
    throw new Error(`Refusing non-local pages without --live (dev rule: mock forms only):\n  ${remote.join('\n  ')}`);
  }
  const config = loadProfile(values.profile);
  const outDir = resolve(values.out ?? join('data', 'verify', new Date().toISOString().replace(/[:.]/g, '-')));
  mkdirSync(outDir, { recursive: true });
  const resumePath = values.resume ? resolve(values.resume) : join(outDir, 'resume.pdf');
  if (!values.resume) writeFileSync(resumePath, '%PDF-1.4\n% placeholder resume for dry-run evidence\n');

  const browser = await launchBrowser({ headless: !values.headed });
  const rows: Array<{ url: string; appId: string; r: ApplyResult }> = [];
  try {
    for (const [i, url] of targets.entries()) {
      const appId = await applicationId(applicantOf(config), url);
      const dir = join(outDir, String(i + 1).padStart(2, '0'));
      const page = await browser.newPage();
      try {
        // Dry mode is the only mode this tool has.
        const r = await applyToForm(page, { url, mode: 'dry', applicationId: appId, ctx: { config, resumePath, source: 'manual' }, outDir: dir });
        rows.push({ url, appId, r });
        console.log(`${r.outcome.padEnd(13)} ${url}\n              ${r.answers.length} filled, ${r.unanswered.length} left for you · ${r.screenshot ?? 'no screenshot'}`);
      } finally {
        await page.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
    // Written even if a form crashed the browser, so finished evidence isn't lost.
    writeFileSync(join(outDir, 'report.md'), report(rows));
    console.log(`\nReport: ${join(outDir, 'report.md')}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main().catch((err: Error) => {
    console.error(err.message);
    process.exit(1);
  });
}
