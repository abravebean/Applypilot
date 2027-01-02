# Chrome Web Store listing

Everything the Developer Dashboard asks for, ready to paste. Kevin uploads it from his own developer account until the
`CWS_*` secrets exist (`RELEASING.md`). Images are in `docs/store/`. Every claim below matches what the code does today;
if behavior changes, change this file with it.

The store has 0.3.1 (published, unlisted, Dec 13 2026). That version still had its own job list, which 0.3.9 removed.

## Package

- Upload the `applypilot-extension` zip from the latest green run of the **Extension** workflow (it has no
  pinned development key, and its version is `0.3.<run number>`).
- Visibility: **Unlisted** at first (share by link), as `RELEASING.md` suggests. Public later.

## Store listing tab

**Name:** ApplyPilot

**Summary** (132 characters at most; it is the manifest's `description`):

> Scan any job posting against your resume: match score, keywords you have and are missing. Plus filling for job application forms.

**Category:** Tools (alternative: Workflow & Planning)

**Language:** English (United States)

**Description:**

> See how well your resume fits a job before you apply, then fill in the application faster. Nothing is made up, and your data stays on your computer.
>
> SCAN ANY JOB IN ONE CLICK
> • Upload your resume once (PDF or Word). Open a job posting on any site and press “Analyze job description”.
> • See your match score, the keywords your resume already has, and the ones it's missing, underlined on the page in green and red.
> • It reads the page only when you press the button.
>
> A ONE-PAGE RESUME FOR THAT JOB
> • “Get tailored resume” picks the lines of your own resume that fit the job best.
> • Your lines are copied word for word. A missing keyword goes in only if you add it yourself, in a line you check.
>
> FORMS FILLED FOR YOU TO CHECK
> • On Greenhouse, Lever and Ashby application forms, press “Fill with ApplyPilot”. Allow it, and the button also shows on Workday, Paylocity, BambooHR, iCIMS and other job sites.
> • In a hurry? Turn on “fill as soon as I open one” for the sites you choose, and forms there fill when you reach them.
> • Page closed or crashed? Open the form again and press “Put back my answers”.
> • Long forms like Workday: press Fill once. Each time you press Next, the new page is filled too.
> • Forms that ask for each past job and school: it presses “Add another” and copies each one from your resume, word for word. Your high school too, once you add it.
> • Workday's “My Experience” page: it adds your school, certifications, languages, websites and skills, picking only what your resume or setup says.
> • On any other form, click the ApplyPilot icon and press “Fill this form”.
> • A one-page resume made for that job, from your own lines, is attached. The panel shows which resume is on the form; one press swaps in your own file.
> • When you press Submit, a copy of your answers is saved by job on your computer, so you can look up what you sent. Delete any copy, or turn it off.
> • A required question you haven't answered is left empty and pointed out. It is never guessed.
> • After Fill, see what is blank or worth a check, and tap to go there. Or press Alt+N to jump to the next one.
> • Going through your saved jobs from the ApplyPilot website? Press “I submitted it, next job” and the next form opens, filled for you to check.
> • It learns from you: answer a new question once, or correct an answer, and the next form gets it right.
> • Type a past employer's phone, address or your reason for leaving once: the next form that asks about that job gets it.
> • For a similar question, it shows your earlier answer to tap. It never guesses.
> • “Tell us about a time when…”: stories you wrote on the ApplyPilot website show under the question, for you to tap.
> • You can change, remove or turn off what it remembers.
> • New computer? Save your setup as a file and load it there. The file goes only where you put it.
> • Before you submit, spelling mistakes in what you wrote are pointed out, checked on your computer.
> • It tells you what to add to your setup, so the next form has fewer questions left.
> • It never presses Submit. You check every answer and submit it yourself.
> • It stops at sign-in and create-account pages, never touches CAPTCHAs, and never fills forms on LinkedIn or Indeed.
>
> YOUR DATA STAYS ON YOUR COMPUTER
> • Your resume and answers are kept in Chrome's storage on this computer. No account, no analytics.
> • Your details reach an employer only when you fill their form and submit it yourself.
> • “Delete all my data” removes everything.
>
> Looking for jobs? The free ApplyPilot website lists openings from companies' own job boards: https://applypilot.kevinvtran.dev

**Icon:** `static/icons/128.png` (already in the package).

**Screenshots** (1280×800, made by the tests with fictional people; regenerate with
`SCREENSHOTS=/tmp/shots npx vitest run tests/e2e.test.ts tests/popup.test.ts` in `apps/extension`):

0. `docs/store/0-scan.png`: “Scan any job posting against your resume”
1. `docs/store/1-form-filled.png`: “The company's form filled for you to check. ApplyPilot never submits.”
2. `docs/store/2-resume-read.png`: “Set up from your resume, read in your browser”
3. `docs/store/3-answers.png`: “Confirm five things to start. Answer more only if you want to.”

**Small promo tile (440×280):** `docs/store/promo-small-440x280.png`
**Marquee (1400×560, optional):** `docs/store/promo-marquee-1400x560.png`

**Official URL:** https://applypilot.kevinvtran.dev (verify the domain in Search Console first, or leave empty)
**Homepage URL:** https://applypilot.kevinvtran.dev/about/#extension
**Support URL:** https://applypilot.kevinvtran.dev/bot/#removal (the contact address is there)

## Privacy practices tab

**Single purpose:**

> Help a job seeker apply to a job they have open: compare the posting with their resume, build a truthful one-page resume for it, and fill that company's application form for them to review and submit themselves.

**Permission justifications:**

| Permission | Why |
|---|---|
| `storage` | Keeps the person's resume, the stories they wrote on the ApplyPilot website for “Tell us about a time” questions, answers (with those they give on a form after pressing Fill, which they can change, remove or turn off), what they typed on an unfinished form for two weeks so a closed page can be put back (never ID, license or account numbers, health or demographics), their own resume file (so Fill can attach it instead of the one made for the job), a copy of the answers on each form they sent after pressing Fill (their last 300 forms; never health, demographics, or ID, license or account numbers; each can be deleted, and it can be turned off), the sites where they turned on filling by itself, the jobs they sent from the website (and, until Chrome closes, the saved jobs that come next in a list they are going through) and the applications they recorded, on their computer. |
| `activeTab`, `scripting` | When the person presses Analyze job description in the toolbar popup, reads the text of the job posting in the current tab to compare it with their resume, on the device, then underlines the keywords on that page (green: on the resume; red: missing). When the person presses Fill this form there, adds the form filler to the current tab and fills the application form from their answers; it never submits. To make the resume for that job, Fill reads the job's description on the form's page, or on that job's own page on the same site (one request, without cookies). Nothing runs on a page until they press one of them. |
| Optional hosts (Workday, Paylocity, BambooHR, iCIMS, iSolved and other application systems; the full list is in the manifest) | Asked for only when the person presses “Show the Fill button on job sites”. When an update adds a site to the list, the sites already allowed keep working, and Chrome asks about the new ones only when they press that button again. Adds the same “Fill with ApplyPilot” button to application forms there. Nothing is filled until the person presses it, or turns on “fill as soon as I open one” for that site (off by default). It never submits. The Fill page gives the access back. |
| Host `applypilot.kevinvtran.dev` | Reads the public file of a job the person pressed “Fill with extension” on, or of the next saved job when they press “I submitted it, next job”, shows that button on the website's job pages, reads the stories the person wrote on that website (kept in their browser) so Fill can offer them, and tells that job's page when they record it as submitted, so their list there shows it as applied. |
| Content script on `job-boards.greenhouse.io`, `boards.greenhouse.io`, `jobs.lever.co`, `jobs.ashbyhq.com` | Adds the “Fill with ApplyPilot” button to application forms. Nothing is filled until the person presses it, or turns on “fill as soon as I open one” for that site (off by default). It never submits. |

**Remote code:** No, I am not using remote code. (All scripts are in the package; the CSP is `script-src 'self'`.)

**Data usage.** What to tick, and why:

- **Personally identifiable information: yes.** The resume and setup hold name, email, phone, address (street and ZIP are optional) and links.
  They are stored only on the device and typed into an employer's form only when the person presses Fill, or on a site where they turned on filling by itself.
- **Location: yes** (address, city and state, typed into application forms that ask).
- **Website content: yes, to be safe.** It reads the job posting when the person asks for a scan, and application forms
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

- [ ] Permissions went down (no `alarms`, no `notifications`): remove those two from the Privacy tab if it still asks.
- [ ] The privacy page is live with its “The Chrome extension” section.
- [ ] Load the zip unpacked once in your own Chrome: scan a posting, and fill one Greenhouse or Lever form (don't submit).
