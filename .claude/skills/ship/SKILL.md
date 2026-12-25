---
name: ship
description: Check, commit, push to main and confirm the ApplyPilot GitHub Actions runs pass. Use when a change is ready to go live.
---

# Ship a change

1. `npm run check:changed` (lint, then changed workspaces and dependents, browser tests included). Fix failures by re-running only the
   failing file (`cd apps/X && npx vitest run tests/foo.test.ts`), then run it once more. CI runs
   `npm run check`, everything, on every push.
2. If behavior a visitor or employer can see changed, the privacy/terms/about/bot text in `apps/web/src/build.ts`
   must say so in the same commit. A new lasting choice gets a file in `decisions/`.
   A fix adds its lesson to CLAUDE.md (what caused it, then the rule): `node scripts/lessons.ts` checks the shape.
3. `git diff --stat` and look for anything personal (resumes, emails, names of people Kevin helps). None may be committed.
4. Commit as `Kevin Tran <abravebean@users.noreply.github.com>`; the message says what changed for the user.
5. `git push origin HEAD:main` (retry network errors up to 4 times). If the session's permissions block it, push the
   thread branch, open a PR with `gh api repos/abravebean/Applypilot/pulls`, and ask Kevin to merge.
6. Watch, don't guess. About every 60s until all runs finish:
   ```sh
   gh api "repos/abravebean/Applypilot/actions/runs?head_sha=$(git rev-parse HEAD)" \
     --jq '.workflow_runs[]|[.id,.name,.status,.conclusion]|@tsv'
   ```
   A workflow whose paths didn't change won't appear. On failure, fetch only the failing job's log tail:
   ```sh
   gh api repos/abravebean/Applypilot/actions/runs/<run>/jobs --jq '.jobs[]|select(.conclusion=="failure")|.id'
   gh api repos/abravebean/Applypilot/actions/jobs/<job>/logs | tail -80
   ```
7. Report in two lines: commit, what changed for the user, runs green (or what failed and the fix).
