// What /bug-scan reads: the source files changed since the commit BUGS.md says was last scanned (or all, with --full), and
// the lines in them that look like a bug this repository has had before. Hints for a reader, not findings.
//   node .claude/skills/bug-scan/scope.ts [--full]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../..');
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

/** Past bugs as a line of code (BUGS.md, "Past patterns"). `not` is what makes such a line fine. */
const PATTERNS: Array<{ name: string; bugs: string; line: RegExp; not?: RegExp; files?: RegExp }> = [
  { name: 'short word matched inside others: use \\b', bugs: 'BUG-4', line: /test: \/(?:[a-z]{3,6}\|)+[a-z]{3,6}\/i/, files: /questions\.ts$/ },
  { name: 'decode of outside text with nothing catching it', bugs: 'BUG-13, 14', line: /decodeURIComponent\(|String\.fromCodePoint\(/, not: /0x10ffff|codePointAt/i },
  { name: 'saved with no turn-taking: use oneAtATime', bugs: 'BUG-9', line: /kv\.set\(KEYS\.(?:jobs|applications|resumes|prefs)\b/, files: /apps\/extension\/src/ },
  { name: 'storage used without a guard: use write() or forget()', bugs: 'BUG-7, 16', line: /localStorage\.(?:setItem|removeItem)\(/, files: /apps\/web\/src\/client\/(?!local\.ts)|apps\/web\/src\/(?!client)/ },
  { name: 'job page redrawn without renderAnew', bugs: 'BUG-11, 15', line: /^\s+render\(d\);/, files: /client\/job\.ts$/ },
  { name: '\\s in a one-line pattern also matches the next line', bugs: 'BUG-10', line: /const [A-Z_]*PHONE[A-Z_]* = \/.*\\s/ },
  { name: 'whole page read as the result of a click', bugs: 'BUG-1', line: /\btext\.split\('\\n'\)\.find\(/, files: /apps\/runner/ },
  { name: 'last button of the page, whichever form it is in', bugs: 'BUG-2', line: /\.last\(\)/, files: /apps\/runner\/src/ },
];

const full = process.argv.includes('--full');
const last = /Last scanned commit: `([0-9a-f]{40})`/.exec(readFileSync(join(root, 'BUGS.md'), 'utf8'))?.[1];
if (!last && !full) throw new Error('BUGS.md names no last scanned commit: run with --full');
let changed = new Map<string, number>();
if (full) changed = new Map(git('ls-files').trim().split('\n').map((f) => [f, 0]));
else {
  try {
    git('cat-file', '-e', `${last}^{commit}`);
  } catch {
    throw new Error(`Commit ${last} is not here: run "git fetch --unshallow origin" first, or --full`);
  }
  for (const l of git('diff', '--numstat', '--no-renames', `${last}..HEAD`).trim().split('\n').filter(Boolean)) {
    const [added, gone, file] = l.split('\t');
    changed.set(file!, (Number(added) || 0) + (Number(gone) || 0));
  }
}
const isSource = (f: string) => /\.(ts|js|mjs|cjs|py|sh|yml)$/.test(f) && !/(^|\/)(tests?|fixtures|dist|node_modules)\//.test(f) && existsSync(join(root, f));
const files = [...changed].filter(([f]) => isSource(f)).sort(([a, x], [b, y]) => y - x || a.localeCompare(b));

console.log(`${full ? 'Every source file' : `Changed since ${last!.slice(0, 7)}`}: ${files.length}`);
for (const [f, n] of files) console.log(`${full ? '' : `${String(n).padStart(5)}  `}${f}`);
console.log('\nLooks like a past bug (check each):');
let hits = 0;
for (const [f] of files) {
  if (f.startsWith('.claude/')) continue;
  readFileSync(join(root, f), 'utf8').split('\n').forEach((l, i) => {
    for (const p of PATTERNS) {
      if ((p.files && !p.files.test(f)) || !p.line.test(l) || p.not?.test(l)) continue;
      hits++;
      console.log(`${f}:${i + 1}  ${p.name} (${p.bugs})`);
    }
  });
}
if (!hits) console.log('none');
