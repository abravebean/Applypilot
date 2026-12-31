# Bugs

Running log. **Last scanned commit: `2096c129b3e09c2bde9bec1e5fd07472f94db1ce`** (2026-12-25, whole repo).

- **CONFIRMED**: reproduced by running the code. **SUSPECTED**: follows from the code, not reproduced.
- Status: `open` (waiting for Kevin), `approved` (may be fixed), `fixed` (with the commit), `won't fix`.
- This repo is public: an unfixed security hole or a leaked secret is never written here. Tell Kevin directly.

Checks at that commit: install, type-check and extension build pass; 5,402 tests pass, 8 skipped, 0 fail; `npm audit` finds 0.
(There was no lint step then.) Line numbers are as of the scanned commit.

| # | Severity | Bug | Label | Status | Fix commit |
|---|---|---|---|---|---|
| BUG-1 | High | Runner records a refused application as sent | CONFIRMED | fixed | `5db9137` |
| BUG-2 | High | Runner can press the wrong button (footer "Subscribe") | CONFIRMED | fixed | `01a36c1` |
| BUG-3 | High | The same job can count as two, and two jobs as one | CONFIRMED | fixed | `d564616` |
| BUG-4 | High | Unrelated questions are answered with the phone number | CONFIRMED | fixed | `b91f8b5` |
| BUG-5 | High | Wrong salary range picked for "$80-100K" | CONFIRMED | fixed | `ea5a366` |
| BUG-6 | High | Names are garbled on the resume and letter PDF | CONFIRMED | fixed | `89a1b78` |
| BUG-7 | Medium | Restoring a backup says it worked when nothing was saved | CONFIRMED | fixed | `58b7256` |
| BUG-8 | Medium | A note being typed is lost on reload or close | CONFIRMED | fixed | `2da06d2` |
| BUG-9 | Medium | Two tabs marking jobs applied keep only one | CONFIRMED | fixed | `6ef41cc` |
| BUG-10 | Medium | Phone number read across lines swallows the ZIP code | CONFIRMED | fixed | `019d21f` |
| BUG-11 | Medium | Adding a keyword leaves the old PDF and letter on screen | CONFIRMED | fixed | `0b1426f` |
| BUG-12 | Medium | "Jobs that need a degree" shows no-degree jobs | CONFIRMED | fixed | `a6f3ab9` |
| BUG-13 | Medium | One bad character code fails a whole job board | CONFIRMED | fixed | `b63808e` |
| BUG-14 | Medium | One malformed link drops a whole seed list or board | CONFIRMED | fixed | `a0f670b` |
| BUG-15 | Medium | An open job page keeps the old match after a resume change in another tab | CONFIRMED | fixed | `22882fc` |
| BUG-16 | Low | Clearing a search throws when storage is blocked | CONFIRMED | fixed | `daa026b` |
| BUG-17 | Low | Letter lines like "I test cases written" | CONFIRMED | fixed | `85446da` |
| BUG-18 | Low | "Do you have a record?" is remembered as an ordinary answer | CONFIRMED | fixed | `610044b` |
| BUG-19 | Low | Adding the same job by hand twice makes two entries | CONFIRMED | fixed | `5ad7354` |
| BUG-20 | Low | Short job numbers count as the same application | CONFIRMED | fixed | `32e2438` |
| BUG-21 | Medium | Extension storage fills up and is never cleaned | CONFIRMED | fixed | #570 |
| BUG-22 | Medium | The longest crawl can hit GitHub's limit before it saves | SUSPECTED | fixed | before #570: `crawl.yml` takes the time already used off the crawl's and saves right after it |
| BUG-23 | Low | False "reposted" note on some job systems | CONFIRMED | fixed | #570 |
| BUG-24 | Low | Hireology boards stop at 500 jobs without saying so | CONFIRMED | fixed | #570 |
| BUG-25 | Low | The lab says a job is gone when the connection failed | CONFIRMED | fixed | #570 |
| BUG-26 | Low | Two saved searches can get the same name | CONFIRMED | fixed | #570 |
| BUG-27 | Low | Unused code | CONFIRMED | fixed | `70ce045` |
| BUG-28 | High | Two visa questions get the "Yes" of "authorized to work" | CONFIRMED | fixed | #371 |
| BUG-29 | Medium | An employee's email box gets the person's own, and "phone and email" gets half | CONFIRMED | fixed | #371 |
| BUG-30 | High | Runner records an application as sent when the site refused it as spam | CONFIRMED | fixed | #372 |
| BUG-31 | High | Runner presses submit while the form is still saving an answer | CONFIRMED | fixed | #376 |
| BUG-32 | High | A job whose place is "( )" stops the site's build | CONFIRMED | fixed | #379 |
| BUG-33 | High | "Are you ineligible to work in the US?" gets the Yes of "eligible" | CONFIRMED | fixed | #380 |
| BUG-34 | High | "Is there anything preventing you from working onsite?" gets the Yes of "can you work onsite" | CONFIRMED | fixed | #385 |
| BUG-35 | Low | "Add a job from another site" sent empty while folded logs an error and says nothing | CONFIRMED | fixed | #439 |
| BUG-36 | Low | Fill stops, and typed answers don't come back, when a site names the job "4512-qa-analyst" on one page and "4512" on the next | CONFIRMED | fixed | #514 |

## High

### BUG-1. Runner records a refused application as sent
- **Where:** `apps/runner/src/engine.ts:487` (`watchAfterSubmit`)
- **Breaks:** the application was never accepted, but it is recorded `submitted` and never tried again.
- **Reproduce:** a mock form whose page already says "Thank you for your interest in Acme" and refuses with "Phone number is required." Submit it with a test token. Outcome: `submitted`.
- **Root cause:** the confirmation words are looked for in the whole page. Only the refusal check compares with the text from before the click.
- **Fix:** look for the confirmation only in lines that are new since the click. (Not the refusal first: a page that did take the application can also say "please complete…", and calling that refused would send it twice.)

### BUG-2. Runner can press the wrong button
- **Where:** `apps/runner/src/engine.ts:444-448` (`submitAndConfirm`)
- **Breaks:** the newsletter form is sent instead of the application. The job is then treated as sent and never retried.
- **Reproduce:** a mock application form with a footer form whose button is "Subscribe". The runner presses "Subscribe"; outcome `unconfirmed`.
- **Root cause:** it takes the last visible submit button on the page, whichever form it belongs to.
- **Fix:** only consider buttons in the form that holds the filled fields, preferring one named like Submit or Apply; with none, stop for review.

### BUG-3. The same job can count as two, and two jobs as one
- **Where:** `packages/core/src/apply/application-id.ts:10` (`postingKey`)
- **Breaks:** the never-apply-twice check misses a repeat, or a second job is skipped as already applied.
- **Reproduce:** `postingKey` of one job on `boards.greenhouse.io` and `job-boards.greenhouse.io` gives two keys. `https://x.com/careers#/job/1` and `#/job/2` give one.
- **Root cause:** hosts that serve the same board aren't treated as one, and everything after `#` is dropped.
- **Fix:** map the known twin hosts to one, and keep a `#/…` part that is a route. Records already in the ledger must still match.

### BUG-4. Unrelated questions are answered with the phone number
- **Where:** `packages/core/src/apply/questions.ts:424`
- **Breaks:** "What does excellent service mean to you?", "Which mobile platforms have you worked on?" and "Phone interview availability" are filled with the phone number.
- **Reproduce:** `answerField` with any of those labels.
- **Root cause:** `/phone|mobile|cell/i` matches inside words ("ex-cell-ent") and anywhere in a question.
- **Fix:** match whole words, and only labels that ask for a number. Anything else goes to the person.

### BUG-5. Wrong salary range picked
- **Where:** `packages/core/src/apply/questions.ts:105` (`parseRange`)
- **Breaks:** a wrong salary answer on a form.
- **Reproduce:** `parseRange('80-100k')` gives `[80, 100000]`. A wish of $45,000 with "$60-80K", "$80-100K", "$100K+" picks "$60-80K".
- **Root cause:** the K is applied only to the number it touches.
- **Fix:** when only the second number has a K and the first is smaller than 1,000, apply it to both. If no range holds the wish, leave it to the person.

### BUG-6. Names are garbled on the PDF
- **Where:** `packages/core/src/tailoring/resume-pdf.ts:23` (`safe`, also used for letters)
- **Breaks:** "Łukasz Żak" prints "?ukasz Zak", "Đặng Văn Đức" prints "?ang Van ?uc", and a "José Núñez" typed with separate accents prints "Jose? Nu?n?ez". Cyrillic and Chinese names print only question marks.
- **Reproduce:** make a resume PDF with those names and read its text.
- **Root cause:** the built-in PDF font covers only Western European letters, and separate accents aren't joined first.
- **Fix:** join accents first (NFC) and map letters such as Ł, Đ and ı. For a name that still can't be written, embed a font that has it or tell the person instead of printing "?".

### BUG-28. Two visa questions get the "Yes" of "authorized to work"
- **Where:** `packages/core/src/apply/questions.ts` (`sponsorship`, `work_authorization`)
- **Breaks:** someone who needs no visa is entered as needing one, which can end the application. "Are you a U.S. Person …? Candidates who require sponsorship …" got the sponsorship "No".
- **Reproduce:** "Will you require us to file a petition for an employment-based visa?" with sponsorship set to no. Answer: `Yes`.
- **Root cause:** the sponsorship rule asked for the word "sponsor", so the next rule took the question for its words "work authorization".

### BUG-31. Runner presses submit while the form is still saving an answer
- **Where:** `apps/runner/src/engine.ts` (`applyToForm`)
- **Breaks:** Ashby saves each answer as it is typed and ignores Submit, without a word, while a save is on its way. The run said "sent, check your email", so the person never applied.
- **Reproduce:** submit the mock form `saves-as-you-type.html` with a server that takes 1.5 s to save. Outcome: `unconfirmed`.
- **Root cause:** nothing waited for the page's own requests between filling and pressing, and leaving the last box starts one more save.
- **Fix:** `saves.ts` leaves the last box, waits until nothing was being sent for a second (20 seconds at most), then presses once. Still saving then: not pressed, back to the person.

### BUG-33. "Are you ineligible to work in the US?" gets the Yes of "eligible"
- **Where:** `packages/core/src/apply/questions.ts` (`answerField`)
- **Breaks:** a question turned around got the answer to the plain one, which can end an application. "Would you accept the job without visa sponsorship?" got No, "Would you refuse to relocate?" got Yes, "opt out of texts" was ticked, and "Name a book you like" got the person's own name.
- **Reproduce:** any of them, with authorized to work and no sponsorship needed.
- **Root cause:** the rules look for a question's usual words and only knew "not" and "never" as words that turn it around.
- **Fix:** `TURNED_AROUND` is read in the question's own sentence and leaves it for the person; a yes-or-no question about an email, phone, name or salary no longer gets the detail itself. 180 oddly worded questions were tried.

### BUG-34. "Is there anything preventing you from working onsite?" gets the Yes of "can you work onsite"
- **Where:** `packages/core/src/apply/questions.ts` (`answerField`)
- **Breaks:** questions whose Yes means trouble (any concerns, any reason you could not, would you mind, is your work authorization temporary) got a Yes, and "Please confirm that you do not need sponsorship" got a No. Either can end an application.
- **Reproduce:** any of them, with everything in setup answered.
- **Root cause:** BUG-33's fix listed words that turn a question around; these turn it by asking for a problem.
- **Fix:** left to the person (`YES_IS_TROUBLE`, `AUTHORIZATION_LIMITED`); a sentence to confirm is answered by what it says (`NEED_DENIED`). No answer changed on 462 real Greenhouse forms.

### BUG-32. A job whose place is "( )" stops the site's build
- **Where:** `apps/web/src/place-words.ts` (`onePlace`)
- **Breaks:** one such job on any board, and no new site is published until it goes. Found on a "Location: ( )" line inside a posting, in the `said-and-shown` check; no board has listed one yet.
- **Reproduce:** `placesIn('( )')`. TypeError: Cannot read properties of undefined.
- **Root cause:** the place's parts were read without asking whether any were left.
- **Fix:** nothing left names no place, and a posting our rules stumble over is now listed with less instead of stopping the build (`readOne` in `to-job.ts`). 2.4 million made-up places run through every place reader: none stops.

### BUG-30. Runner records an application as sent when the site refused it as spam
- **Where:** `apps/runner/src/engine.ts` (`watchAfterSubmit`)
- **Breaks:** Ashby keeps the form up and says "We couldn't submit your application. Your application submission was flagged as possible spam". The run said "sent, check your email", so the person never applied.
- **Reproduce:** submit the mock form `refused-as-spam.html`. Outcome: `unconfirmed`.
- **Root cause:** the message has none of the words of a form's own errors, and anything unclear counts as sent.
- **Fix:** its own outcome, `refused`: not sent, never tried again, the rest of the run stops, and the person is asked to apply in their usual browser.

## Medium

### BUG-29. An employee's email box gets the person's own, and "phone and email" gets half
- **Where:** `packages/core/src/apply/questions.ts` (`email`)
- **Breaks:** "Oakline employee email address" got the applicant's address; "best phone number and email to reach you" got only the email.
- **Root cause:** the rule matches the word "email" anywhere in the question.

### BUG-7. Restoring a backup says it worked when nothing was saved
- **Where:** `apps/web/src/client/local.ts:342` (`restoreBackup`), message in `client/saved.ts:375`
- **Reproduce:** fill the browser's storage, then restore a backup on /saved/. It says "Restored 1 job from the backup." and nothing is there.
- **Root cause:** the result of `write()` is ignored.
- **Fix:** check each write and say that the browser's storage is full.

### BUG-8. A note being typed is lost on reload or close
- **Where:** `apps/web/src/client/saved.ts:361`
- **Reproduce:** on /saved/, type a note and reload without clicking elsewhere. The note is gone.
- **Root cause:** notes are saved only on `change`, which fires when the box loses focus.
- **Fix:** also save on `input`, after a short pause, and on `pagehide`.

### BUG-9. Two tabs marking jobs applied keep only one
- **Where:** `apps/extension/src/applications.ts:7`, called at `background.ts:185`; the same pattern in `setPrefs` at `background.ts:171`
- **Breaks:** the lost job can be offered again, which risks applying twice.
- **Reproduce:** call `markApplied` for two jobs at once. Only the last is kept.
- **Root cause:** read, change, write with nothing making the second wait.
- **Fix:** run these through one queue, as `changePlaces` already does.

### BUG-10. Phone number read across lines
- **Where:** `packages/core/src/onboard/parse-resume.ts:547` (`PHONE_ABROAD`)
- **Reproduce:** a resume with "+1 503-555-0161" and "97201 Portland" on the next line gives the phone "+1 503-555-0161 9720".
- **Root cause:** `\s` in the pattern also matches a line break.
- **Fix:** allow only spaces and tabs.

### BUG-11. Adding a keyword leaves the old PDF and letter on screen
- **Where:** `apps/web/src/client/job.ts:649`
- **Breaks:** the person downloads a resume without the keyword they just added, and the story part of the kit is empty.
- **Reproduce:** on a job page, open the apply kit, then add a missing keyword. The PDF link still has the old resume.
- **Root cause:** it calls `render(d)`, not `renderAnew(d)`, which clears what was made from the old resume.
- **Fix:** call `renderAnew(d)`. Same pattern as #303.

### BUG-12. "Jobs that need a degree" shows no-degree jobs
- **Where:** `apps/web/src/plain-search.ts:87`
- **Reproduce:** search "jobs that need a degree" or "jobs that require a degree". The "No degree needed" filter turns on.
- **Root cause:** the pattern accepts "a degree" as well as "no degree", and only "with a degree" is excepted.
- **Fix:** turn the filter on only with a "no", "without" or "not required" in the phrase.

### BUG-13. One bad character code fails a whole job board
- **Where:** `packages/core/src/discovery/normalize.ts:24` (`decodeEntities`)
- **Reproduce:** `decodeEntities('&#99999999;')` throws RangeError, so the board's read fails.
- **Root cause:** no upper limit before `String.fromCodePoint`.
- **Fix:** leave codes above 0x10FFFF as they are.

### BUG-14. One malformed link drops a whole seed list or board
- **Where:** `apps/crawler/src/seeds.ts:91`, `apps/crawler/src/trust.ts:72`
- **Reproduce:** `seedsFromText` with a board link holding `%E0%A4%A` throws URIError.
- **Root cause:** `decodeURIComponent` on outside text with nothing catching the error.
- **Fix:** one safe decode helper; skip only the bad link.

### BUG-15. An open job page keeps the old match
- **Where:** `apps/web/src/client/job.ts:724`
- **Reproduce:** open a job, change the resume in another tab. The open page keeps "12% match"; after a reload it is 27%.
- **Root cause:** the `storage` listener redraws only the tracking buttons.
- **Fix:** use the check at `job.ts:740` there too.

## Low

### BUG-16. Clearing a search throws when storage is blocked
- **Where:** `apps/web/src/client/local.ts:200,204`. **Reproduce:** block storage, search, clear: a script error on the page (the list still works).
- **Root cause / fix:** `removeItem` has no guard; give it the same one as `write()`.

### BUG-17. Letter lines like "I test cases written"
- **Where:** `packages/core/src/tailoring/said.ts:88` (`firstPerson`). **Reproduce:** `firstPerson('Test cases written for 3 apps', true)`; also "Test plans reviewed weekly".
- **Root cause / fix:** the first word is taken as a verb when it is a noun. Return null when a later past participle has the first words as its subject. Same pattern as #316.

### BUG-18. "Do you have a record?" is remembered
- **Where:** `packages/core/src/apply/remembered.ts` (the private-question list). **Reproduce:** ask whether that question may be remembered: yes.
- **Root cause / fix:** the wording is missing from the list; add it.

### BUG-19. Adding the same job by hand twice
- **Where:** `apps/web/src/client/saved.ts` (the `add-job` form). **Reproduce:** add "Cook" at "Diner" twice: two entries.
- **Root cause / fix:** no check for the same title and company; point to the one already there.

### BUG-20. Short job numbers count as the same application
- **Where:** `apps/extension/src/filler/steps.ts:45`. **Reproduce:** `sameApplication` of bamboohr `/careers/45` and `/careers/46` is true.
- **Root cause / fix:** only ids of 3 or more digits are compared; also compare the last path part. It matters only when moving between jobs in one tab.

### BUG-35. "Add a job from another site" sent empty while folded
- **Where:** `apps/web/src/client/saved.ts` (the `add-job` form). **Reproduce:** on My jobs, press the form's Add from a script without opening the fold: "An invalid form control with name='title' is not focusable", and no message.
- **Root cause / fix:** the browser's own check can't point at a box in a closed fold. The form now checks itself, opens the fold, says what is missing and goes to that box.

### BUG-36. Fill stops when a site names the job in two ways
CONFIRMED, Low, `apps/extension/src/filler/steps.ts` (`otherJob`, from the fix of BUG-20). "/jobs/4512-qa-analyst" and then
"/jobs/4512/apply" were read as two jobs, so Fill didn't go on to the next page and what was typed didn't come back.
Test: `apps/extension/tests/steps.test.ts`.

## Suspected

### BUG-21. Extension storage is never cleaned
- **Where:** `apps/extension/src/site-fill.ts:54`, `tailor.ts:18`, `static/manifest.json`.
- **Breaks:** each job sent from the site keeps its full text and tailored resume. At Chrome's 10 MB limit, saving a job or "I applied" would fail.
- **Steps:** send jobs from the site until 10 MB is reached (not tried). **Cause:** nothing removes old ones. **Fix:** drop the text and resume of old jobs; keep the record that they were applied to.

### BUG-22. The longest crawl can hit GitHub's limit before it saves
- **Where:** `.github/workflows/crawl.yml:60,92,107,121`.
- **Breaks:** up to a whole crawl is lost. **Steps:** 300 minutes of crawl, 45 of backfill, 10 of logos and the setup add up to about the 360 allowed; needs all to run long. **Fix:** save the state before the logos and take the backfill's time from the crawl's.

### BUG-23. False "reposted" note
- **Where:** `apps/crawler/src/crawl.ts:262`; `sources/index.ts:857,1007,1149`.
- **Cause:** Paylocity, Oracle and iSolved reads leave out jobs over 60 days old, so one still listed looks closed. **Steps:** let a job pass 60 days, then list a second with the same title and place. **Fix:** report the ids left out for age, and don't count them as closed.

### BUG-24. Hireology stops at 500 jobs
- **Where:** `apps/crawler/src/sources/index.ts:781`. **Steps:** read a board with over 500 jobs; the rest look closed. **Cause:** a 5-page limit without `truncated`. **Fix:** set `truncated`.

### BUG-25. The lab says a job is gone when the connection failed
- **Where:** `apps/web/src/client/lab.ts:146`. **Steps:** go offline, open a job in the lab. **Cause:** a failed request and a missing job both return null. **Fix:** tell them apart and offer to try again.

### BUG-26. Two saved searches can get the same name
- **Where:** `apps/web/src/client/jobs.ts:533`. **Steps:** save two searches that differ only in company, visa or posting date. **Cause:** `searchName` leaves those out. **Fix:** add them.

### BUG-27. Unused code (confirmed by search)
- `fillContextFor` (`apps/extension/src/fill-context.ts:50`), `setApplicationStatus` and `listApplications` (`applications.ts`), and the `dailyAlert` preference (`store.ts`) are used only by tests or nothing. **Fix:** remove.

## Checked and fine

- `approve-cli --hours abc` is refused.
- Very long, malformed, script-like and emoji searches; bad job links; empty, junk and very large pasted resumes: no script errors.
- The race and ethnicity rule also matches "embrace" and "trace", but all it does is leave the question to the person.
- No `/g` regex is reused with `.test`. No hard-coded secrets in the files or, since the fixes, in the git history.

## Past patterns to look for again

1. Part of a page keeps the first resume's answer after the resume changes (#303, bugs 11 and 15).
2. A control's helper text is read as its value.
3. A resume line that isn't the person's own action is put after "I" (#316, bug 17).
4. A short word matched inside longer words or whole questions (bugs 4 and 12).
5. A decode or parse of outside text with nothing catching the error (bugs 13 and 14).
6. Read, change, write on shared storage without a queue (bug 9).
7. A save whose failure is ignored (bugs 7 and 16).
8. Text from the whole page read as the result of a click (bug 1).
