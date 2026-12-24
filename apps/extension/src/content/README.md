# Form filler

`filler.ts` is the content script on company application forms: Greenhouse (`job-boards.` / `boards.greenhouse.io`,
including the embed inside an employer's site), Lever (`jobs.lever.co`) and Ashby (`jobs.ashbyhq.com`). See
`static/manifest.json`. Every `*.ts` file directly in this folder is built into `dist/content/<name>.js` as a classic
script; helpers live in `src/filler/`.

If the person presses "Show the Fill button on job sites", Chrome asks once and the script also runs on the systems in
`src/sites.ts` (optional host permissions; `syncJobSites` registers it). "Turn off" on the Fill page gives that back.

On any other site it is added to the open tab only when the person presses "Fill this form" in the toolbar popup
(`activeTab`, no extra site access). There it fills one form only (`applicationFields`), so a newsletter box beside the
application is left alone, and it says to look for boxes it missed. A resume built in the popup on the same posting is
attached (`formOfPosting`).

The popup finds a form in a frame by asking the frames (`ap-has-form`, then `ap-fill-now` to one of them); a frame it
can't reach is offered in a tab of its own. Lists opened by a button (`menu` fields: BambooHR, Workday, Paylocity) are
opened and picked from, never typed in. Workday's work history is copied from the resume (`work-history.ts`). "Copy this
form's layout" (`form-layout.ts`) gives a form's structure without answers, to fix what Fill missed.

Which resume goes on the form (`filler/resume-part.ts`): one made for the job, unless the person chose their own file
on the Fill page or on this form. For a job that isn't in their list, `filler/posting.ts` reads the posting on the
form's own page, or on the page the form belongs to on the same site, and the background builds the same one-page resume
from it (`ap-tailor`). No description found: their own file goes in, and the panel says so. The panel names the resume,
shows it, and swaps on one press.

A copy of what was sent (`filler/sent-page.ts`, `src/sent.ts`): when the person presses the form's own Next or Submit on
a form they used Fill on, the answers on it are noted; they count as sent once Submit is pressed. Private answers are
stored as "answered" only. The Fill page lists the copies by job, each with Delete.

How it works:

- When the page shows an application form (core `looksLikeApplication`), it adds one "Fill with ApplyPilot"
  button. Nothing is filled until the person presses it.
- It asks the background for `fillPayload` (`src/fill-context.ts`): the person's config, the job this page belongs
  to, that job's one-page resume and a cover letter built only from it. Personal data never leaves the browser.
- It reads the form with core `apply/form-scan.ts` (the same reader the runner uses) and answers each question
  with core `apply/questions.ts` (the same rules as the runner).

After Fill, every question it handled has a colored outline and a tag that says the same in words (`filler/marks.ts`):
green "✓" is filled, yellow dashed "? Check" is filled but worth a look (from an earlier form, a pay figure, a written
letter, something the page put there), thick red "! Needs you" is empty or refused by the form. `filler/review.ts` keeps
them true while the person answers: it only reads the page. The panel lists the red and yellow ones; pressing one goes
to it, and "OK" turns a yellow one green. To mark a question, call `mark()`; never set an outline elsewhere.

Spelling: once a written answer's box is left, the background checks it (`src/spell.ts`: nspell with the US English
list copied into `dist/spell/` at build, plus `static/spell/job-words.txt`, words that 12 or more employers' postings
use and the list lacks). Rules are core `apply/spelling.ts`: few and sure, never names. A mistake makes the question
yellow with "Fix" (changes the box only on that press) and "OK" (the word is right). Nothing is sent or stored.

Rules it keeps: fill only from the person's own answers; a required question it can't answer is left empty,
outlined and listed (never guessed); a sign-in or create-account step stops it; a CAPTCHA is left to the person;
a job already recorded as applied is not filled again; LinkedIn and Indeed are never touched. It never presses
Submit. The person reviews, submits, and can press "I submitted it" to record the application.

Tests: `tests/filler.test.ts` (built script on the runner's local mock forms) and `tests/e2e.test.ts` (the real
unpacked extension on a mock form served at a Greenhouse address).

## The website's job pages (`site.ts`)

`site.ts` runs only on `https://applypilot.kevinvtran.dev/job/*`. It sets `data-applypilot-extension="1"` on the
page's root element (and fires `applypilot-extension`) so the page shows its "Fill with extension" button, and
when that button (`button[data-applypilot-fill="<job id>"]`) is pressed it sends only the id to the background.
The background (`src/site-fill.ts`) reads `d/<id>.json` from the site itself, refuses forms the filler can't fill,
keeps the job (marked `fromSite`, so a refresh doesn't drop it), and opens the company's form in a new tab. The
page gets a status line in `[data-applypilot-status]` and nothing else. The page can't choose the address opened.

While the visitor goes through saved jobs one by one, the button also carries `data-applypilot-next="<id>,<id>"`: the
jobs after this one. The background keeps them until Chrome closes (`src/queue.ts`); "I submitted it, next job" on a
form then opens the next one's form in that tab, and it is filled when it comes on screen. When a job from the site is
recorded as submitted, `site.ts` sets `data-applypilot-applied="<job id>"` on the root element and fires
`applypilot-applied`, so the page marks it applied. The page is told that id and nothing else.
