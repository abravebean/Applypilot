// Opens the built desktop app with a throwaway data folder, checks that a new user lands on setup,
// and saves a screenshot of the window.  npm run build && node electron/smoke.mjs [screenshot.png]
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = mkdtempSync(join(tmpdir(), 'applypilot-smoke-'));
// APPLYPILOT_EXE=<packaged binary> checks a packaged build instead of the dev copy.
const exe = process.env['APPLYPILOT_EXE'];
const args = exe ? [] : [appDir];
if (process.platform === 'linux') args.unshift('--no-sandbox');
const app = await electron.launch({ args, ...(exe ? { executablePath: exe } : {}), env: { ...process.env, APPLYPILOT_HOME: home } });
try {
  const win = await app.firstWindow();
  await win.waitForSelector('text=Welcome to ApplyPilot', { timeout: 30_000 });
  const title = await win.title();
  const url = win.url();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) throw new Error(`Unexpected page ${url}`);
  // The page has no Node access.
  const node = await win.evaluate(() => typeof (globalThis).require);
  if (node !== 'undefined') throw new Error('The page can reach Node');
  if (process.argv[2]) await win.screenshot({ path: process.argv[2] });
  // The bundled resume readers load lazily: make sure a Word resume still reads in the packaged app.
  await win.setInputFiles('#drop input[type=file]', join(appDir, 'tests/fixtures/resumes/maria-lopez-rn.docx'));
  await win.click('form[data-wiz="1"] button[type=submit]');
  await win.waitForSelector('form[data-wiz="2"]', { timeout: 30_000 });
  if ((await win.inputValue('[name=firstName]')) !== 'Maria') throw new Error('Resume was not read');
  console.log(`OK: "${title}" at ${url}, data in ${home}`);
} finally {
  await app.close();
}
