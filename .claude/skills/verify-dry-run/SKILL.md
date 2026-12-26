---
name: verify-dry-run
description: Prove an ApplyPilot form fill before anything is approved. Fills application forms in dry-run mode, stops before submit, and saves a screenshot, the exact values entered and where each came from. Use after changing questions.ts, the apply engine or a profile, or before approving a batch.
---

# Verify a dry run

ApplyPilot never submits on its own. A form is submitted only with an approval token Kevin signs for that
application and the exact values its dry run filled (`packages/core/src/apply/approval.ts`). This skill
produces the evidence he reviews before signing.

## Rules (from the project brief)

- During development, run against the local mock forms only (`apps/runner/tests/fixtures/forms/`).
  The tool refuses any other page unless `--live` is passed.
- Use `--live` only when Kevin has said so for that page, on his own computer. It is still a dry run.
- Never run `node src/cli.ts apply` and never run `approve-cli.ts`: approving is Kevin's step, needs his
  passphrase and refuses to run without an interactive terminal.
- Never guess an answer to make a form "ready". A question left for the person is a correct result.

## Steps

1. From `apps/runner` (needs Chromium: `npx playwright install chromium` once):

   ```sh
   node src/verify-cli.ts --profile example --all-fixtures --out /tmp/verify
   ```

   Or name forms: `node src/verify-cli.ts --profile example tests/fixtures/forms/lever.html`.
   For a real person's profile, add `--resume <their tailored resume PDF>` so the evidence shows the
   resume's fingerprint.

2. Open `/tmp/verify/report.md`. For each form check:
   - **Result**: `ready` (every required question answered), `needs_review` (questions left for the person),
     `blocked` (CAPTCHA, sign-in or account wall: never bypassed), `refused` (real runs only: the site called it spam and sent
     nothing; never tried again, the person applies in their usual browser).
   - **Fields table**: every value entered and its source (`profile: ...`, `answers: ...`, `resume: ...`).
     A value whose source doesn't make sense is a bug in `packages/core/src/apply/questions.ts`.
   - **Left for the person**: each must be a real gap (a question only they can answer), not a missed rule.
   - **Wording notes**: generated text flagged by `packages/core/src/tailoring/tone.ts`.

3. Look at each screenshot (`NN/dry-filled-*.png`) and confirm the form shows what the table says, and that
   the submit button was not pressed (no confirmation text).

4. For a bug: write a failing test in `packages/core/tests/questions.test.ts` using the form's exact
   question wording, fix the rule, rerun this skill.

## Batch runs (Brandon, Star)

`node src/cli.ts dry-run --profile <folder> --jobs <jobs.json>` writes `~/.applypilot/data/runs/<profile id>/<batch>/` with
`log.jsonl`, `log.csv` and `summary.txt`: one row per job with the fields, answers, evidence and result.
Rerunning skips forms already filled (resumes after a crash); `--refill` redoes them. Report the summary
and the batch folder to Kevin; he approves with `node src/approve-cli.ts <batch folder>`, then runs `node src/cli.ts apply ...` himself.
Profiles for real people stay outside the repo (or under the gitignored `apps/runner/profiles/`).
