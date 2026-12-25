// The lessons in CLAUDE.md: one line each, few enough that every session reads them all.
//   node scripts/lessons.ts       checks their shape
//   node scripts/lessons.ts --pr  also that a pull request with a fix brings one (lessons.yml sets PR_TITLE and PR_BODY; the
//                                 checkout is GitHub's merge commit, so HEAD^1 is the base)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX_LESSONS = 12;
const MAX_LINES = 150;
const LESSON = /^- .{10,190} \(#\d+\)$/;
const SAYS_FIX = /\b(?:fix(?:e[sd])?|bugs?|BUG-\d+|regression|hotfix)\b/i;
const root = join(import.meta.dirname, '..');

const file = readFileSync(join(root, 'CLAUDE.md'), 'utf8').trimEnd().split('\n');
const start = file.findIndex((l) => l.startsWith('## Lessons'));
const end = file.findIndex((l, i) => i > start && l.startsWith('## '));
const lessons = start < 0 ? [] : file.slice(start, end < 0 ? undefined : end).filter((l) => l.startsWith('- '));

const problems: string[] = [];
if (file.length > MAX_LINES) problems.push(`CLAUDE.md has ${file.length} lines, over ${MAX_LINES}`);
if (!lessons.length) problems.push('CLAUDE.md has no lessons');
if (lessons.length > MAX_LESSONS) problems.push(`${lessons.length} lessons, over ${MAX_LESSONS}: move one to decisions/lessons.md`);
for (const l of lessons) if (!LESSON.test(l)) problems.push(`not one short line ending in its pull request "(#12)": ${l}`);

if (process.argv.includes('--pr')) {
  const added = (...files: string[]) =>
    execFileSync('git', ['diff', '--unified=0', 'HEAD^1', 'HEAD', '--', ...files], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
      .map((l) => l.slice(1));
  const fix = SAYS_FIX.test(process.env.PR_TITLE ?? '') || added('BUGS.md').some((l) => /^\| BUG-\d+ .*\| fixed \|/.test(l));
  const brought = added('CLAUDE.md', 'decisions/lessons.md').some((l) => LESSON.test(l));
  if (fix && !brought && !/^\W*Lesson:\W*none\W+\w+/im.test(process.env.PR_BODY ?? ''))
    problems.push('this fix brings no lesson: add a line under "Lessons" in CLAUDE.md, or write "Lesson: none, <why>" in the description and push again');
}

for (const p of problems) console.error(p);
if (!problems.length) console.log(`Lessons fine: ${lessons.length}, CLAUDE.md ${file.length} lines.`);
process.exitCode = problems.length ? 1 : 0;
