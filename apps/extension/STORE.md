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

**Summary** (132 characters at most; it is the manifest's `description`, 129 characters):

> Scan any job posting against your resume: match score, keywords you have and are missing. Plus filling for job application forms.

**Category:** Tools (alternative: Workflow & Planning)

**Language:** English (United States)

**Description:**

> ApplyPilot shows how well your resume fits a job and helps you fill the application, without making anything up and without sending your data anywhere.
>
> SCAN ANY JOB IN ONE CLICK
> • Upload your resume once (PDF or Word). Open a job posting on any site and press Scan this job.
> • See your resume match score, the posting's keywords your resume already has, and the ones it's missing.
> • It reads the page only when you press Scan, on your computer. Nothing is sent anywhere.
>
> A TRUTHFUL RESUME FOR EACH JOB
> • Builds a resume from the lines already on yours that fit the job best.
> • Every line is copied word for word. A missing keyword is added only when you click it to say you have it.
>
> FORMS FILLED FOR YOU TO CHECK
> • On Greenhouse, Lever and Ashby application forms, press “Fill with ApplyPilot”: it fills your answers and attaches your resume, tailored to the job.
> • On other companies' application forms, click the ApplyPilot icon and press “Fill this form”.
> • On ApplyPilot's website, “Fill with extension” opens the company's form ready to fill.
> • A required question you haven't answered is left empty and pointed out. It is never guessed.
> • It never presses Submit. You check every answer and submit it yourself.
> • It stops at sign-in and create-account pages and never touches CAPTCHAs. It never applies to the same job twice, and it never fills forms on LinkedIn or Indeed.
>
> LOOKING FOR JOBS?
> • Search them free at applypilot.kevinvtran.dev. The extension itself does not look for jobs.
>
> YOUR DATA STAYS ON YOUR COMPUTER
> • Your resume, answers and applications are kept in Chrome's storage on this computer. No account, no server, no analytics.
> • Your details reach an employer only when you fill their form and submit it yourself.
> • “Delete all my data” on the setup page removes everything.

**Icon:** `static/icons/128.png` (already in the package).

**Screenshots** (the store takes up to 5; 1280×800; `0-scan.png` comes from `tests/popup.test.ts` with the same SCREENSHOTS setting, the rest from the end-to-end test with a fictional nurse, Maria Lopez; regenerate with
`SCREENSHOTS=/tmp/shots npx vitest run tests/e2e.test.ts` in `apps/extension`):

0. `docs/store/0-scan.png`: “Scan any job posting against your resume”
1. `docs/store/1-form-filled.png`: “The company's form filled for you to check. ApplyPilot never submits.”
2. `docs/store/2-resume-read.png`: “Set up from your resume, read in your browser”
3. `docs/store/3-answers.png`: “Your answers, saved once. Anything you skip is left for you.”

**Small promo tile (440×280):** `docs/store/promo-small-440x280.png`
**Marquee (1400×560, optional):** `docs/store/promo-marquee-1400x560.png`

**Official URL:** https://applypilot.kevinvtran.dev (verify the domain in Search Console first, or leave empty)
**Homepage URL:** https://applypilot.kevinvtran.dev/about/#extension
**Support URL:** https://applypilot.kevinvtran.dev/bot/#removal (the contact address is there)

## Privacy practices tab

**Single purpose:**

> Help a job seeker apply to a job they have open: compare the posting with their resume, build a truthful resume for it, and fill that company's application form for them to review and submit themselves.

**Permission justifications:**

| Permission | Why |
|---|---|
| `storage` | Keeps the person's resume, answers and recorded applications on their computer. |
| `activeTab`, `scripting` | When the person presses Scan this job in the toolbar popup, reads the text of the job posting in the current tab to compare it with their resume, on the device, then underlines the keywords on that page (green: on the resume; red: missing). When the person presses Fill this form there, adds the form filler to the current tab and fills the application form from their answers; it never submits. Nothing runs on a page until they press one of them. |
| Host `applypilot.kevinvtran.dev` | On its job pages, shows the “Fill with extension” button, and reads the public file of the job the person pressed it on. |
| Content script on `job-boards.greenhouse.io`, `boards.greenhouse.io`, `jobs.lever.co`, `jobs.ashbyhq.com` | Adds the “Fill with ApplyPilot” button to application forms. Nothing is filled until the person presses it, and it never submits. |

**Remote code:** No, I am not using remote code. (All scripts are in the package; the CSP is `script-src 'self'`.)

**Data usage.** What to tick, and why:

- **Personally identifiable information: yes.** The resume and setup hold name, email, phone, city and links.
  They are stored only on the device and typed into an employer's form only when the person presses Fill.
- **Location: yes** (city and state, used to answer location questions on forms).
- **Website content: yes, to be safe.** It reads the open job posting when asked to scan it, and application forms
  to fill them; all of it stays on the device.
- Health, financial, authentication, personal communications, web history, user activity: **no.**

Tick all three certifications: data is not sold or transferred to third parties outside the approved use
cases; not used or transferred for purposes unrelated to the single purpose; not used to determine
creditworthiness or for lending.

**Privacy policy URL:** https://applypilot.kevinvtran.dev/privacy/#extension (the page's “The Chrome extension”
section lists what it stores and every request it makes).

## Distribution tab

- Payments: free.
- Regions: United States (the questions are US-focused), or all regions.

## Before pressing Submit

- [ ] Developer account registered (one-time fee) and email verified.
- [ ] The privacy page is live with its “The Chrome extension” section (it deploys with this change).
- [ ] Load the zip unpacked once in your own Chrome: scan a posting, and fill one Greenhouse or Lever form (don't submit).
