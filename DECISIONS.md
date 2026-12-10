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
