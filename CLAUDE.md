# ApplyPilot: notes for Claude

Job-search product: nightly crawler of public job boards -> static jobs site (GitHub Pages) + Chrome extension +
a local form runner. Owner Kevin Tran (`abravebean`). Read this file instead of exploring; open only the files
the task names. Big files (`engine.ts` 35 KB, `app.ts` 44 KB, `build.ts` 28 KB, `questions.ts` 27 KB): grep for
the symbol and read that range, never the whole file.

## Rules that never bend

- Never automate LinkedIn or Indeed. Never solve or bypass CAPTCHAs, create accounts, or enter emailed codes.
- Never invent resume content: every tailored line traces verbatim to the user's resume (`core/tailoring/validator.ts`).
- Never guess an answer to a required question: leave it for the person. Never apply to the same job twice.
- A user's first run is a dry run. Nothing is submitted without Kevin's signed approval token (`core/apply/approval.ts`).
- Personal data stays on the user's computer; the repo, site and crawler hold public job data only.
- In development, only local mock forms (`apps/runner/tests/fixtures/forms/`). Never submit to a real employer.
- Respect robots.txt and rate limits; never route around a block (Workday 429s and SmartRecruiters robots are skipped on purpose).
- Legal pages must stay true: if behavior changes, update privacy/terms/about/bot text in `apps/web/src/build.ts` in the same commit.
- A change a visitor would notice gets a line in `apps/web/src/whats-new.ts`, and `help-pages.ts` (questions, extension page) must stay true.

## Map (npm workspaces, Node 24 runs `.ts` directly, imports carry the `.ts` extension)

| Workspace | What | Start at |
|---|---|---|
| `packages/core` | Pure rules, no fs/db/env. Import as `@applypilot/core/<dir>/<file>.ts` | `ranking/` score, skills, blockers · `tailoring/` select, fit, validator, resume-pdf, tone · `discovery/` sources (greenhouse/lever/ashby), pay, catalog · `onboard/` parse-resume (+ headings, dates, entries), setup · `apply/` questions, approval, ledger, run-log, application-id |
| `apps/crawler` | Nightly crawl into per-board JSON state | `crawl.ts`, `classify.ts` (field/level rules; place rules are in `core/config/places.ts`), `robots.ts`, `seeds.ts`, `store.ts`, `cli.ts` |
| `apps/web` | Static site built from crawler state; resume match runs only in the browser | `mcp/` (the add-on for Claude, an MCP server people install from `/claude/`), `phone/` (the Fill bookmark for phones: the extension's filler with the answers inside, made on `/phone/`), `build.ts` (pages + legal text + esbuild of `client/*.ts`), `to-job.ts` (posting → listed job, in worker threads), `same-text.ts` (a text many jobs share, kept once), `near.ts` (miles around a city), `company.ts` (company page facts), `shared.ts`, `fit.ts`, `tailor.ts`, `export.ts`, `client/job.ts` |
| `apps/extension` | Chrome MV3 (resume scan popup + form filler only; its page is just Fill setup; finding jobs is the website's job) | `src/popup/popup.ts`, `src/app/app.ts` (setup), `content/filler.ts` + `filler/`, `site-fill.ts` |
| `apps/runner` | Local form filler: dry runs with evidence; submits only approved values | `engine.ts`, `batch.ts`, `cli.ts`; skill `verify-dry-run` |

To look for jobs shown wrong (town, pay, hours, level): skill `read-as-visitor`.

Past decisions: `DECISIONS.md` (numbered, closed) and `decisions/` (add a file `<PR number>-<topic>.md` for a new one, so
changes made at the same time don't conflict). `DEPLOY.md` explains the Pages workflow.

## Data flow

1. `crawl.yml` → `apps/crawler/src/cli.ts crawl` reads public job boards (`sources/index.ts`) → per-board JSON in `.crawl-state` (Actions cache; no database).
2. `jobs-site.yml` → `apps/web/src/build.ts` → static pages plus data files ending in `.js` (so Cloudflare keeps them) → GitHub Pages.
3. Visitor's browser: resume, saved jobs and searches stay in localStorage (`ap.*.v1`, `client/local.ts`). The lab's models run in a web worker.
4. Extension: `chrome.storage` (`src/store.ts`). It gets a job from the site (`site-fill.ts`), fills the form and never submits.
5. Runner: `~/.applypilot` (profile, signed approvals, ledger, evidence).

Outside services: the job systems' public APIs, USAJOBS (with a free key, `USAJOBS_KEY` and `USAJOBS_EMAIL` in the repo's secrets), Common Crawl, FormSubmit (feedback), optional Google sign-in, Google's Indexing API (`tell-google.ts`: addresses of new and closed job pages, after each publish, signed in without a key). No paid API and no AI service.

## Commands

```sh
npm ci                                  # once per fresh container (~5s)
npm run check                           # everything: lint, typecheck, every test (~9 min; CI does the same in ~5 on every push and pull request)
npm run check:changed                   # before pushing: lint, then changed workspaces and their dependents, browser tests included
npm run check:fast                      # inner loop: same without browser tests (seconds; ~4 min when the extension is included)
node scripts/check.ts web core          # name workspaces
cd apps/X && npx vitest run tests/foo.test.ts -t "name"   # one test
```

`check` prints one line per passing step and only the tail of a failure. Re-run just the failing file while fixing. Lint (`npm run lint`, `.oxlintrc.json`) holds only rules that find bugs.
A bug's test is named after it: `tests/bugs/bug-NN-….test.ts`, browser ones in `apps/web/tests/ui/bugs/`. `/bug-scan` looks for new ones.
Build the site locally without network: `node apps/web/scripts/demo-state.ts <listings.json> --out /tmp/state --today YYYY-MM-DD`
then `node apps/web/src/build.ts --state /tmp/state --out /tmp/dist`.

## Shipping

- Commit as `Kevin Tran <abravebean@users.noreply.github.com>` (`git config user.name/user.email` in a fresh clone).
- Pushing to `main` is approved and auto-deploys. Push nowhere else without asking. If a cloud session blocks a direct
  main push, push the thread branch and open a PR for Kevin.
- CI: `crawl.yml` (asked every two hours because GitHub starts scheduled runs hours late; crawls when the last one was saved 6 hours ago, so about twice a day, up to 300 minutes each; saves the crawl state, then starts the site's build; merging meanwhile is fine),
  `jobs-site.yml` (on every push and after a crawl: `test` and `build` side by side, then `publish`, one run at a time and never
  an older run over a newer one, then `check-live` and `tell-google`; a run that says a newer one publishes its change is fine),
  `extension.yml`, `runner.yml`. Each runs only when its paths change. `check.yml` runs `npm run check` on every push and pull request, beside a
  scan of dependencies and one for secrets in the whole history (`.gitleaks.toml` lists what is public on purpose). A failed run on main opens an issue labeled `run-failed` (`run-failed.yml`).
- After pushing, watch the run instead of guessing:
  `gh api "repos/abravebean/Applypilot/actions/runs?head_sha=$(git rev-parse HEAD)" --jq '.workflow_runs[]|[.name,.status,.conclusion]|@tsv'`
  On failure: `gh api repos/abravebean/Applypilot/actions/runs/<id>/jobs --jq '.jobs[]|select(.conclusion=="failure")|.id'`
  then `gh api repos/abravebean/Applypilot/actions/jobs/<job id>/logs | tail -80`.

## Fragile areas

- `core/apply/questions.ts` RULES run in order and the first match wins: test a new pattern against ordinary questions too, with whole words.
- `apps/runner/src/engine.ts` after the submit click: anything unclear counts as sent, so a wrong reading loses an application for good.
- `application-id.ts`: changing the key changes who "already applied"; old ledger records must still match.
- Job page: whatever is made from a resume must go through `renderAnew` when the resume changes.
- Storage writes can fail (full or blocked): use `write()`, check its result. Extension changes to a shared key go through a queue.
- Text from boards and resumes is outside data: guard every decode and parse; one bad item must not fail the whole read.
- Known bugs and patterns are in `BUGS.md`: read it before changing these files, and keep its statuses true.

## Gotchas

- Site styles use only the color names at the top of `apps/web/static/style.css` (`--surface`, `--ink`, `--accent`…), never a color of their own, or dark mode breaks. New page: add it to the dark list in `apps/web/tests/ui/home-look.test.ts`.
- Live site: https://applypilot.kevinvtran.dev (Cloudflare in front of the Pages custom domain; repo var `SITE_URL`).
- The Claude cloud sandbox can't reach job boards, `*.github.io` or the live site (proxy 403). Crawl in Actions; judge the live site
  from the deploy job's log (job counts, stats.json check) or ask Kevin. Chromium for tests is preinstalled; don't `playwright install`.
- Only `gh api` (REST) works from the sandbox; `gh pr`/GraphQL don't.
- The web list page must never fetch per-job files (that would reveal resume fit to the host). Full-text matching only
  on a job page the visitor opens.
- `data/list.js`, `data/stats.json`, `cities.js`, `zips.js` and the `d/*.gz` packs are also read by installed copies of the add-on for Claude (`src/mcp/`), which don't update themselves: add to them, don't change their shape. Raise `VERSION` in `mcp/server.ts` when a tool changes.
- Implied skills are for scoring only; never show them as "on your resume". Pay only as a posting states it.
- Jobs first seen on a board's first read get no invented date ("date not listed"). Year-only resume dates stay "YYYY".
- Web UI tests (`apps/web/tests/ui`, see `tests/QA.md`): wait for the jobs list with `listReady()` (it waits for `body[data-ready="1"]`; the count and first rows are built ahead of time). New page or flow → add it to the QA.md matrix and a test.
- Runner tests set `APPLYPILOT_WAIT_SCALE=0.2` (vitest.config.ts) so mock pages don't wait the real 20s timeouts.
- The default `node` in a cloud container can be v22: `export PATH=/opt/node24/bin:$PATH`. Extension tests read the built files: run `node build.mjs` in `apps/extension` first.

## Lessons (every fix adds one; `node scripts/lessons.ts` checks)

One line each: what caused it, then the rule, then the pull request. Update a line rather than add a near copy. At most 12
here: move the one least likely to bite again to `decisions/lessons.md`, and search that file before working in an area.
The same mistake twice becomes a test, and its line goes. This repo is public: nothing about a real person.

- "Security guard atlanta" sent before any job had loaded kept its bare words. Test a search at each stage of loading: before the first jobs, between the two lists, and after. (#572)
- "Security guard atlanta" found 1 job, "security guard near atlanta" 41. Then "Memphis" in the city box, right under it, still meant three Memphises and gave Louisville's jobs. Try real searches in several wordings, in every box that takes them, and read the first ten towns. (#570, #573)
- The Dec 30 crawl died in its first hour: two workers saved one board at once, and that one error ended all the others. Let saves of one thing take turns, and catch errors per item. (#566)
- "Relatives here? If yes, give their full name" got the person's own name, on a lender's form. Try long questions that hold a familiar word at the end, not only short labels. (#565)
- The job files outgrew their room three times and words were cut, though 72,000 were copies. Weigh the whole site (`site-room`) and look for doubles before cutting. (#562)
- The live check failed on a good site: it wanted more than 4 facts on whichever job came first, and that posting said little. A test on live data may only ask what is true of every job. (#561)
- New tests printed PDFs with Chromium, which the Firefox and Safari runs don't install, and those run only after a merge. Start `site-ui.yml` on the branch when a test opens a browser itself. (#552)
- 137 of 840 made-up resumes lost a fact, though 24 designs had tests: each design was tried with one person. Mix people, layouts and files (`resume-bank/sweep.ts`), and compare every box. (#550)
- Around New Year two date rules went wrong: May 2026 graduates read as not done yet, new jobs saying "January 6, 2026" as a year old. Test date rules as if it were December and January. (#519)
- A bachelor's was matched to "Bachelors" by the rule, yet the page stayed empty: lists you type in go another way. Draw 462 real forms as pages, run Fill, and read what the page holds. (#512)
- "Finance" was fixed, yet "cybersecurity" and 10 more broad words kept the same gap. When one word is wrong, count every word like it, and read 100 of the jobs a fix adds. (#547)
- 47 of 1,182 postings were said to need a degree though a lower line took experience instead: only one sentence was read. Read the whole posting for what undoes a demand. (#457)
