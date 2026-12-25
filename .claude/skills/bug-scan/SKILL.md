---
name: bug-scan
description: Look for bugs in what changed since the last scan, check for repeats of past ones, and update BUGS.md. Use for "/bug-scan", "scan for bugs" or a regular check; "/bug-scan full" reads the whole repository.
---

# Bug scan

Finds and lists bugs. It fixes nothing: Kevin approves the list first (step 6).

1. Read `CLAUDE.md` (fragile areas, lessons) and `BUGS.md` (statuses, past patterns). Nothing else yet.
2. `node .claude/skills/bug-scan/scope.ts` prints the files changed since the last scanned commit, biggest change first, and
   lines there that look like a past bug. For `/bug-scan full`: `node .claude/skills/bug-scan/scope.ts --full` (every source
   file). No files: say so, and go to step 5 to move the commit forward.
3. Read each file listed: the changed part (`git diff <last>..HEAD -- <file>`) and the function around it, and whoever calls it.
   In a full scan read every file. Look for: wrong logic, unhandled errors and promises, races, edge cases (empty, very long,
   twice, malformed), timeouts and rate limits, lost data, secrets, injection, unused code. Then check every line under "looks
   like": each is only a hint. Not style.
4. Try to disprove each one. Reproduce it with a small throwaway script or test outside the repository, on made-up data and
   local mock forms only: never a real employer, never an email. **CONFIRMED** means you ran it and saw it. Anything else is
   **SUSPECTED**. Drop what you disproved, and add it to "Checked and fine" if it would fool the next scan too.
5. Update `BUGS.md`: a row and a section for each new bug (next BUG number; where, what breaks, how to reproduce, root cause,
   fix; status `open`), a new line under "Past patterns" when the cause is new, today's date and the scanned commit
   (`git rev-parse HEAD`) in "Last scanned commit". An old bug that is back gets its row reopened, with the new commit.
   **This repository is public:** a security hole that isn't fixed, or a secret, never goes in the file. Tell Kevin directly.
6. Commit only `BUGS.md`, then show Kevin the new bugs in a few lines, worst first, and stop. Once he approves, set those rows to
   `approved`, and for each: a failing test in `tests/bugs/` (browser ones in `tests/ui/bugs/`) named after it, the fix, the
   tests, its own commit, and `fixed` with that commit.

Past patterns worth a search of their own go in `PATTERNS` in `scope.ts`, so the next scan looks for them for free.
