# Chrome Web Store listing (draft)

Everything the Developer Dashboard asks for, ready to paste. Kevin submits it from his own developer account
(`RELEASING.md`, step 2: first upload by hand, then the workflow publishes updates). Images are in `docs/store/`.
Every claim below matches what the code does today; if behavior changes, change this file with it.

## Package

- Upload the `applypilot-extension` zip from the latest green run of the **Extension** workflow (it has no
  pinned development key, and its version is `0.3.<run number>`).
- Visibility: **Unlisted** at first (share by link), as `RELEASING.md` suggests. Public later.

## Store listing tab

**Name:** ApplyPilot

**Summary** (132 characters at most; it is the manifest's `description`, 124 characters):

> Scan any job posting against your resume: match score, keywords you have and are missing. Plus job matches and form filling.

**Category:** Tools (alternative: Workflow & Planning)

**Language:** English (United States)

**Description:**

> ApplyPilot helps you find jobs that fit you and apply faster, without making anything up and without sending your data anywhere.
>
> SCAN ANY JOB IN ONE CLICK
> • Upload your resume once (PDF). Open a job posting on any site and press Scan this job.
> • See your resume match score, the posting's keywords your resume already has, and the ones it's missing.
> • It reads the page only when you press Scan, on your computer. Nothing is sent anywhere.
>
> FIND JOBS THAT FIT
> • Reads the ApplyPilot job list (public postings read every night from companies' own job boards), plus companies you name on Greenhouse, Lever, Ashby or Workday.
> • Keeps the jobs that match your titles and area, and scores each from 0 to 100 against your resume, with the reasons, the gaps, and requirements that could rule you out (a clearance, citizenship, no sponsorship).
> • Shows the pay only when the posting states it.
> • Optional morning alert for new strong matches.
>
> A TRUTHFUL ONE-PAGE RESUME FOR EACH JOB
> • Picks the bullet points on your own resume that fit the job best and fits them on one page.
> • Every line is copied word for word from your resume. Nothing is added, reworded or invented, and a check refuses any line it can't trace back.
> • A short cover letter built from the same lines.
>
> FORMS FILLED FOR YOU TO CHECK
> • On Greenhouse, Lever and Ashby application forms, press “Fill with ApplyPilot”: it fills your answers and attaches the tailored resume.
> • On ApplyPilot's website, “Fill with extension” opens the company's form ready to fill.
> • A required question you haven't answered is left empty and pointed out. It is never guessed.
> • It never presses Submit. You check every answer and submit it yourself.
> • It stops at sign-in and create-account pages and never touches CAPTCHAs. It never applies to the same job twice, and it never fills forms on LinkedIn or Indeed.
>
> YOUR DATA STAYS ON YOUR COMPUTER
> • Your resume, answers, jobs and applications are kept in Chrome's storage on this computer. No account, no server, no analytics.
> • Your details reach an employer only when you fill their form and submit it yourself.
> • “Delete all my data” in Settings removes everything.

**Icon:** `static/icons/128.png` (already in the package).

**Screenshots** (the store takes 5; 1280×800; `0-scan.png` comes from `tests/popup.test.ts` with the same SCREENSHOTS setting, the rest from the end-to-end test with a fictional nurse, Maria Lopez; regenerate with
`SCREENSHOTS=/tmp/shots npx vitest run tests/e2e.test.ts` in `apps/extension`):

0. `docs/store/0-scan.png`: “Scan any job posting against your resume”
1. `docs/store/1-jobs.png`: “Your jobs, ranked for your resume”
2. `docs/store/2-job.png`: “Why each job fits, and a one-page resume made only from your own lines”
3. `docs/store/3-form-filled.png`: “The company's form filled for you to check. ApplyPilot never submits.”
4. `docs/store/4-resume-read.png`: “Set up from your resume PDF, read in your browser”

**Small promo tile (440×280):** `docs/store/promo-small-440x280.png`
**Marquee (1400×560, optional):** `docs/store/promo-marquee-1400x560.png`

**Official URL:** https://applypilot.kevinvtran.dev (verify the domain in Search Console first, or leave empty)
**Homepage URL:** https://applypilot.kevinvtran.dev/about/#extension
**Support URL:** https://applypilot.kevinvtran.dev/bot/#removal (the contact address is there)

## Privacy practices tab

**Single purpose:**

> Help a job seeker find jobs that fit their resume and apply to them: scan a job posting they have open against their resume, rank public job postings against their resume, build a truthful one-page resume for a job, and fill that company's application form for them to review and submit themselves.

**Permission justifications:**

| Permission | Why |
|---|---|
| `storage` | Keeps the person's resume, answers, found jobs, tailored resumes and recorded applications on their computer. |
| `alarms` | One daily alarm (8:00 local) to refresh the job list for the optional morning alert. |
| `activeTab`, `scripting` | When the person presses Scan this job in the toolbar popup, reads the text of the job posting in the current tab to compare it with their resume, on the device. Nothing runs on a page until they press it. |
| `notifications` | The optional morning alert listing new strong matches. |
| Host `boards-api.greenhouse.io`, `api.lever.co`, `api.ashbyhq.com` | Reads the public job lists of companies the person adds (these boards' public job APIs). |
| Host `applypilot.kevinvtran.dev` | Reads ApplyPilot's own public job list and job files; on its job pages, shows the “Fill with extension” button. |
| Content script on `job-boards.greenhouse.io`, `boards.greenhouse.io`, `jobs.lever.co`, `jobs.ashbyhq.com` | Adds the “Fill with ApplyPilot” button to application forms. Nothing is filled until the person presses it, and it never submits. |
| Optional host `*.myworkdayjobs.com`, `*.myworkdaysite.com` | Asked only when the person adds a company's Workday career site, and only for that one site; reads its public job list. Given back when the company is removed. |

**Remote code:** No, I am not using remote code. (All scripts are in the package; the CSP is `script-src 'self'`.)

**Data usage.** What to tick, and why:

- **Personally identifiable information: yes.** The resume and setup hold name, email, phone, city and links.
  They are stored only on the device and typed into an employer's form only when the person presses Fill.
- **Location: yes** (city and state, used to judge which jobs are nearby).
- **Website content: yes, to be safe.** It keeps the text of job postings it found and reads application forms
  on the page to fill them; all of it stays on the device.
- Health, financial, authentication, personal communications, web history, user activity: **no.**

Tick all three certifications: data is not sold or transferred to third parties outside the approved use
cases; not used or transferred for purposes unrelated to the single purpose; not used to determine
creditworthiness or for lending.

**Privacy policy URL:** https://applypilot.kevinvtran.dev/privacy/#extension (the page's “The Chrome extension”
section lists what it stores and every request it makes).

## Distribution tab

- Payments: free.
- Regions: United States (the job list and the questions are US-focused), or all regions.

## Before pressing Submit

- [ ] Developer account registered (one-time fee) and email verified.
- [ ] The privacy page is live with its “The Chrome extension” section (it deploys with this change).
- [ ] Load the zip unpacked once in your own Chrome: add one real Workday company in Settings and press Find new
      jobs, to see Workday answer the extension (it can't be tried from the build machine).
