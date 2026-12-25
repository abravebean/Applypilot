// Lint everything, then type-check and test: every workspace (--all), or only the ones a change touches and those that depend on them.
//
//   node scripts/check.ts            changed vs origin/main, plus uncommitted and untracked files
//   node scripts/check.ts --all      every workspace (`npm run check`, and CI)
//   node scripts/check.ts --fast     skip the real-browser test files (Playwright/Chromium); for inner-loop edits
//   node scripts/check.ts web core   name workspaces yourself (folder names)
//
// Prints one line per passing step and the tail of the output only for a failing one, so a run costs few tokens.
// Exit code 1 if anything failed.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const args = process.argv.slice(2);
const fast = args.includes('--fast');
const all = args.includes('--all');
const named = args.filter((a) => !a.startsWith('--'));

// Test files that launch a real browser. --fast skips them; CI always runs them.
const BROWSER_TESTS: Record<string, string[]> = {
  web: ['tests/e2e.test.ts', 'tests/ui/**'],
  extension: ['tests/e2e.test.ts'],
  runner: ['tests/engine-dry.test.ts', 'tests/engine-real.test.ts', 'tests/batch.test.ts', 'tests/bugs/**'],
};
// Heaviest last, so quick failures show first.
const ORDER = ['core', 'crawler', 'web', 'extension', 'runner'];

type Ws = { dir: string; name: string; pkg: string; deps: string[] };
const workspaces: Ws[] = ['packages', 'apps'].flatMap((top) =>
  readdirSync(join(root, top))
    .filter((d) => existsSync(join(root, top, d, 'package.json')))
    .map((d) => {
      const pkg = JSON.parse(readFileSync(join(root, top, d, 'package.json'), 'utf8'));
      return { dir: `${top}/${d}`, name: d, pkg: pkg.name, deps: Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }) };
    }),
);

function git(...a: string[]): string {
  try {
    return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

function changedFiles(): string[] {
  const base = git('merge-base', 'HEAD', 'origin/main').trim() || 'HEAD';
  const committed = git('diff', '--name-only', base, 'HEAD');
  const working = git('status', '--porcelain', '--untracked-files=all')
    .split('\n')
    .map((l) => l.slice(3).split(' -> ').pop()!);
  return [...new Set([...committed.split('\n'), ...working].map((f) => f.trim()).filter(Boolean))];
}

function pick(): Ws[] {
  if (all) return workspaces;
  if (named.length) return workspaces.filter((w) => named.includes(w.name));
  const files = changedFiles();
  const hit = new Set<Ws>();
  for (const f of files) {
    const w = workspaces.find((w) => f.startsWith(w.dir + '/'));
    if (w) hit.add(w);
    // Root config touches everything; docs and workflow files touch nothing.
    else if (/^(package(-lock)?\.json|tsconfig\.base\.json)$/.test(f)) return workspaces;
  }
  // Add dependents until nothing changes (core -> everything, crawler -> web).
  for (let grew = true; grew; ) {
    grew = false;
    for (const w of workspaces) {
      if (!hit.has(w) && w.deps.some((d) => [...hit].some((h) => h.pkg === d))) {
        hit.add(w);
        grew = true;
      }
    }
  }
  if (!hit.size) console.log(`No workspace changed (${files.length} files: docs/CI only). Use --all to check everything.`);
  return [...hit];
}

function run(cmd: string, argv: string[], cwd: string, env: Record<string, string> = {}): Promise<{ ok: boolean; out: string; ms: number }> {
  const t = Date.now();
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { cwd, env: { ...process.env, FORCE_COLOR: '0', CI: process.env.CI ?? '1', ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ ok: code === 0, out, ms: Date.now() - t }));
  });
}

const tail = (s: string, n = 60) => s.replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').slice(-n).join('\n');
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

const chosen = pick().sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));
let failed = 0;
const started = Date.now();

// The whole repository in about a second: rules that find bugs, not style (.oxlintrc.json).
const lint = await run('npx', ['oxlint', '--quiet', '-f', 'unix'], root);
if (lint.ok) console.log(`ok   lint ${secs(lint.ms)}`);
else {
  failed++;
  console.log(`FAIL lint\n${tail(lint.out)}`);
}

// Typecheck is ~0.5s per workspace (tsc 7): run them all at once.
const tcs = await Promise.all(chosen.map((w) => run('npx', ['tsc', '--noEmit', '-p', '.'], join(root, w.dir))));
chosen.forEach((w, i) => {
  const r = tcs[i]!;
  if (r.ok) console.log(`ok   typecheck ${w.name} ${secs(r.ms)}`);
  else {
    failed++;
    console.log(`FAIL typecheck ${w.name}\n${tail(r.out)}`);
  }
});

// Tests: one workspace at a time, so browser suites don't fight over CPU and time out.
for (const w of chosen) {
  const pkg = JSON.parse(readFileSync(join(root, w.dir, 'package.json'), 'utf8'));
  if (!pkg.scripts?.test) continue;
  const skip = fast ? (BROWSER_TESTS[w.name] ?? []) : [];
  const extra = skip.flatMap((f) => ['--exclude', f]);
  const r = await run('npm', ['test', '--silent', '--', '--reporter=agent', ...extra], join(root, w.dir), skip.length ? { SKIP_UI_SITE: '1' } : {});
  const counts = tail(r.out, 1e9).match(/Tests\s+(.*)/)?.[1]?.trim() ?? '';
  const note = skip.length ? ` (skipped browser tests: ${skip.join(', ')})` : '';
  if (r.ok) console.log(`ok   test ${w.name} ${secs(r.ms)} ${counts}${note}`);
  else {
    failed++;
    console.log(`FAIL test ${w.name} ${counts}\n${tail(r.out)}`);
  }
}

console.log(`${failed ? 'FAILED' : 'PASSED'}: ${chosen.map((w) => w.name).join(', ') || 'nothing'} in ${secs(Date.now() - started)}`);
process.exit(failed ? 1 : 0);
