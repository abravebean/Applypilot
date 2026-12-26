# ApplyPilot

Find jobs in any field, see how well each one fits your resume, get a truthful one-page resume for it, and fill
the company's application form for you to review and submit. It runs in your browser, and your data stays there.

![The job fit report: twelve helpers check a sample job for a made-up person, then show the score, the gaps and a new resume](apps/web/static/demo.gif)

```mermaid
flowchart LR
  A[Crawl public job boards nightly] --> B[Static jobs site] --> C[Match your resume in your browser] --> D[12 agents check fit, deal-breakers, proof] --> E[You apply on the company site]
```

Two parts share one job index:

- **The jobs site** (`apps/web`): open roles from tens of thousands of company job boards, searchable and filterable, with
  resume matching that runs only in the visitor's browser. Rebuilt every night by the crawler. Free to host:
  see [DEPLOY.md](DEPLOY.md).
- **The Chrome extension** (`apps/extension`): tailored one-page resumes and application-form filling.

```
packages/core    @applypilot/core: the rules. Ranking, tailoring + the no-invention validator and the one-page fit,
                 discovery (Greenhouse/Lever/Ashby parsers, normalizing, company-board lookup), the HTTP client,
                 form-question matching, the resume parser, setup -> config. No files, database or env.
apps/crawler     Nightly crawler: reads public job boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, BambooHR, Breezy HR, Personio,
                 Gem, Teamtailor, JazzHR, Hireology, Paylocity, Oracle, iSolved, AppliTrack, Workday, USAJOBS, and a few employers' own careers sites) politely into per-board state. Public job data only. robots.txt honored.
apps/web         The jobs site: static pages + a compact index; search, filters, resume matching in the browser.
apps/extension   Chrome extension (Manifest V3) on core.
apps/runner      Form runner on your computer: dry runs with screenshots, approval-only submission (README inside).
```

The personal bot (Auto-Apply-Bot) uses the same `@applypilot/core`.

## The jobs site

```bash
node apps/crawler/src/cli.ts crawl --state apps/crawler/data/state --budget-min 10   # reads boards (needs internet)
node apps/web/src/build.ts --state apps/crawler/data/state --out apps/web/dist         # builds the site
npx serve apps/web/dist                                                                 # look at it
npm test -w @applypilot/crawler && npm test -w @applypilot/web
```

| Page | What it does |
|---|---|
| `/` | `open_roles`: search, filters with live counts (field, workplace, posted, level, city, pay), sort by relevant / newest / highest pay, 50 at a time; state in the URL so searches can be shared |
| `/job/?id=` | Facts, a short summary, a link to apply on the company's own site, save / I applied, and the visitor's fit with matched and missing skills |
| `/resume/` | Reads a PDF (or pasted text) in the browser; the person confirms titles, skills, years and states; only those are kept, in localStorage. "Delete my data" clears everything |
| `/saved/` | Saved and applied jobs (localStorage) |
| `/why/`, `/questions/`, `/whats-new/`, `/extension/` | About, common questions, what changed (add a line in `whats-new.ts`), getting the Chrome extension (`STORE_LINK` in `help-pages.ts`) |
| `/companies/`, `/about/`, `/privacy/`, `/terms/`, `/bot/` | Company list; how it works; privacy policy; terms; crawler facts, opt-out and removal requests |

Match score (0-100, in the browser): skills the posting asks for that the resume shows (40, requirements weigh more
than nice-to-haves once the full text loads), title closeness (30), experience asked vs held (20), location (10).
Jobs in an unrelated field with an unrelated title get 40% of that.

## The extension

| Step | What happens | Where |
|---|---|---|
| Scan | The toolbar popup scores the open job posting against the person's resume: keywords they have and are missing, underlined on the page | `src/popup/popup.ts`, `src/scan.ts` |
| Setup | Only for the Fill button: resume PDF is read in the browser into a draft the person checks; then the questions only they can answer (work authorization, sponsorship, relocation, salary, consent; EEO always "decline"). The extension does not look for jobs; the website does | `src/app/app.ts`, `src/profile.ts` |
| Resume | One page, every line verbatim from their resume, validated before and after, built in the browser with pdf-lib | `src/tailor.ts`, `src/resume-pdf.ts` |
| Fill | The company form (Greenhouse, Lever and Ashby on the page, any other site from the popup) is filled from their own answers for them to review and submit | `src/content/filler.ts`, `src/fill-context.ts` |
| Fill with extension | A button on the website's job pages: the extension reads that job's file from the site, keeps the job, and opens the company's form; the page learns only a status line | `src/content/site.ts`, `src/site-fill.ts` |
| Never twice | "I submitted it" on the form records the job, so it is never filled again | `src/applications.ts` |

Everything is stored in `chrome.storage.local`. The only network call is to the ApplyPilot site, for the file of a job
the person pressed "Fill with extension" on.
The extension never submits an application.

### Try it

```bash
npm install                                  # once, at the repo root
npm run build -w @applypilot/extension       # → apps/extension/dist
```

Then open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose `apps/extension/dist`.
Setup opens by itself.

### Tests

```bash
npm test -w @applypilot/core
cd apps/extension && npx vitest run tests/data.test.ts tests/fill-context.test.ts
# End to end: loads dist/ into Chrome and goes through setup, the feed, a resume download and "I applied".
CHROME_PATH="/path/to/Chromium or Chrome for Testing" SCREENSHOTS=docs/screenshots npx vitest run tests/e2e.test.ts
```

Branded Google Chrome no longer loads unpacked extensions from the command line, so the end-to-end test needs
Chromium or Chrome for Testing (`npx playwright install chromium` provides one). Job-board calls in the tests are
answered locally, so nothing leaves the machine.

## Before charging money

- **Chrome Web Store listing.** Draft ready in [apps/extension/STORE.md](apps/extension/STORE.md) (text, permission
  reasons, data-use answers, images). Needs Kevin's developer account to submit.
- **Payments.** Not built. Stripe Payment Link plus a license check, or the Web Store's own options.
- **Privacy policy and terms.** Everything stays in the browser. The person's details go only to the forms they submit.
- **Legal review** of form filling, each ATS's terms of use, and EEO handling. The extension declines every
  demographic question by default and never submits for the person.

See [DECISIONS.md](DECISIONS.md), and [decisions/](decisions/) for the newer ones.
