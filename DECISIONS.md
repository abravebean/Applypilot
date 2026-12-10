# Decisions

Choices made while building ApplyPilot. Each is the safest reversible option; the first table needs Kevin.

## Waiting on Kevin

| # | Decision | What I did for now |
|---|---|---|
| 1 | **The form-filler patch** | Not written here, as asked. `src/content/` is the slot, the build bundles it as content scripts, and `src/fill-context.ts` hands it the person's answers and the job's resume as a file. Merge when the patch arrives. |
| 3 | **Pricing** | Nothing is charged; no payment code. |
| 4 | **Name** | "ApplyPilot" and the blue check mark. Check for trademark conflicts before the Web Store listing. |
| 5 | **Landing page** | `apps/site` is not in the repo; the jobs site (`apps/web`) is the public page. |

## Made, and reversible

| # | Decision | Why |
|---|---|---|
| 6 | **One app page** (opened from the toolbar button; setup opens on install) instead of a small popup. | Setup, the feed and job details need room; a popup closes when you click away. A side panel can come later. |
| 7 | **Companies are the source of jobs.** The person names companies in setup; ApplyPilot finds each one's Greenhouse, Lever or Ashby board. | These APIs list one company's jobs at a time; there is no cross-company search. Greenhouse matches are verified by the name the board reports; Lever and Ashby (no name) only by exact joined name with jobs listed, shown for the person to confirm. |
| 8 | **Location filter**: their city plus nearby cities they list, or US remote if they tick it. Other jobs are not stored. | Same rule as the bot. |
| 9 | **Main roles come from the person's own target titles** (new `coreRoleFor` in core). | Core gave full bullets only to roles with QA or engineering words, so a nurse's nursing jobs got one line each. QA profiles keep the old rule; a career changer whose roles match none of their targets keeps full bullets everywhere. |
| 10 | **The resume PDF is built with pdf-lib in Helvetica**, the same one-column layout as the bot's. | Runs in the browser with no server. Text is real and selectable for ATS parsers. Characters the standard fonts lack become plain text (→ becomes ->) instead of failing. |
| 11 | **The tailored resume is rebuilt on demand**; only its result (ok, pages, the chosen lines) is stored. | The content is deterministic, and storing PDFs would grow storage with every job. |
| 12 | **PDF resumes only** in the extension (plus paste-as-text). | As specified. Word support existed only in the removed desktop app (see git history before its removal). |
| 13 | **"Strong match" (80+), "Worth a look" (60-79), "Weak match"** instead of the bot's auto/review/skip. | The extension never applies by itself, so "auto" means nothing here. |
| 14 | **Delete all my data** in Settings clears everything ApplyPilot stored. | The person's data, the person's call. |
| 15 | **Your personal bot's CI** will fail on GitHub until the core package is reachable there (it depends on `../applypilot/packages/core`). | Publish core as a private package, or vendor it, when you push. |
| 16 | **Built-in company list: 22 companies, each board checked by hand on 2026-12-09** (Greenhouse by the name the board reports, Lever/Ashby by listing jobs), and re-checked live before it is added. Four candidates failed the check and were left out. | Ideas from speedrun's job board: browse by field instead of typing names. It is tech-heavy because hospitals, schools and big retailers mostly use Workday, iCIMS or Taleo, which need the person's own account. Grow it the same way: check each board first. |
| 17 | **Pay comes only from what a posting says**, US dollars, within believable salary or hourly bounds; funding, 401k, bonus and budget amounts are ignored. | A wrong pay number is worse than none. |
| 18 | **Daily alert at 8:00 local, on by default, only for new strong matches (80+).** | Applying early matters most; an alert for every new job would be noise. Needs the `alarms` and `notifications` permissions. |
| 19 | **Removed the parked desktop (Electron) app** (`apps/desktop`), Dec 10 2026. | Never shipped, not in CI, and replaced by the website and extension. Kevin said to do what was recommended. It is in git history if ever wanted. |
| 20 | **Submitting will need an approval token only Kevin can make** (`core/apply/approval.ts`). Ed25519: he holds the private key (passphrase-protected, on his computer, never in the repo); code that submits holds only public keys. A token names one application and the fingerprint of the exact values its dry run filled, expires, and works once. `verifyApproval` is the only way to get a `SubmitPermit`, and `assertPermit` refuses a hand-made one. | "Dry run unless I say so" stops depending on anyone remembering it. Nothing in the repo submits today; any future submit path must take a `SubmitPermit`. It can't stop someone who has both the key and its passphrase. |
| 21 | **One application id per person (email) and posting (normalized link)**, plus a ledger (`core/apply/ledger.ts`): "submitting" is written before the click, and a run that died after it never retries; a finished dry run is not filled again on a rerun. | Never apply twice, and resume a crashed batch without refilling the same forms. |
| 22 | **One log row per job per batch** (`core/apply/run-log.ts`): every field, its value, where it came from, the screenshot, the values fingerprint and the result, as JSON lines and CSV. | Check Brandon's and Star's runs in minutes instead of re-running them. |
| 23 | **Number boxes for "years of experience" get the person's own years, rounded down.** Years with a named skill or tool ("years of Python") go to the person. "Able to work without sponsorship?" and "Are you under 18?" are answered the right way round. | A wrong yes/no on sponsorship reads as needing a visa; overstating years is a false claim. |
| 24 | **Generated prose (cover letter, "why us") is checked for machine-sounding wording** (`core/tailoring/tone.ts`). It is never rewritten, since its lines are the person's own resume lines: strong tells send the question to the person, milder ones are logged. | Recruiters notice AI wording; rewriting would break "every line traces to the resume". |
| 25 | **A lean form runner (`apps/runner`) brings back only the form filler from the removed desktop app**: batch dry runs with screenshots and exact values, one log row per job, the approval tool and the evidence skill. No Electron, dashboard or database: jobs come from a jobs.json, state lives in a per-person ledger folder. Kevin chose this on Dec 10 2026. | Unattended dry-run batches for Brandon and Star need a runner; the extension leaves Submit to the person on each page. |
| 26 | **The jobs site has its own look ("Horizon")**: indigo gradient header, search card floating over it, each job a soft white card, plain headings instead of the `open_roles`-style monospace ones. Light only, system fonts (Inter where installed), nothing loaded from font hosts. Kevin picked it from 4 options on Dec 10 2026. | The first design was too close to the speedrun talent site it was modelled on; the site should look polished and clearly its own. |
| 27 | **City search covers every US city a job lists, typed any way** ("Dallas, Texas", "dallas tx"): the index now carries the city of every location, not just the first, and a city without jobs still becomes an honest filter. **Internship terms are read from the title** (summer/fall/winter/spring), never guessed. **"Help me search"** is a short question flow that only sets URL filters; answers are not stored. Filter groups fold. Kevin asked for this Dec 10 2026. | People search by the city they live in, written their own way; students search internships by term. |
