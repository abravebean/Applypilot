# ApplyPilot runner

Fills company application forms on your own computer, for you or someone who asked you to help.
Nothing is submitted unless you approved exactly what was filled.

```sh
cd apps/runner
npx playwright install chromium            # once
node src/approve-cli.ts keygen             # once: your passphrase-protected approver key in ~/.applypilot/

node src/cli.ts dry-run --profile ~/applypilot/brandon --jobs ~/applypilot/brandon/jobs.json
#   fills each form, stops before submit, blocks any data the page tries to send
#   writes ~/.applypilot/data/runs/<profile>/<batch>/ log.jsonl, log.csv, summary.txt + a screenshot and values.json per form
node src/approve-cli.ts ~/.applypilot/data/runs/brandon/<batch>     # you review each form's values, type "yes", enter your passphrase
node src/cli.ts apply --profile ~/applypilot/brandon --jobs ~/applypilot/brandon/jobs.json
#   submits only approved forms, and only if they fill the same values again
```

Guarantees:

- **Approval token.** Submitting needs a token signed by your key for that application and the fingerprint of the
  exact values its dry run filled; it expires and works once. `approve-cli` runs only in an interactive terminal
  and asks for your passphrase every time, so no script, cron job or agent can approve.
- **Never twice.** One application id per person (email) and posting. "Submitting" is recorded before the click,
  and a run that died after it is never retried. A dry rerun skips forms already filled (`--refill` redoes them).
- **Never guessed.** A required question the profile can't answer is left for the person and listed in the log.
  CAPTCHAs, sign-ins and account walls (Workday, iCIMS, Taleo...) stop the run; they are never bypassed.
- **Evidence.** `node src/verify-cli.ts --all-fixtures` fills the mock forms and writes `report.md` with every
  field, its value and where it came from. It refuses non-local pages unless you pass `--live` (still a dry run).

Profiles are folders with the five documents core's setup produces (see `profiles/example`). Keep real people's
profiles outside the repo or under the gitignored `profiles/`. Runs, ledger and evidence go to `~/.applypilot/data`
(one place per computer, so "never twice" holds whatever folder you run from).
