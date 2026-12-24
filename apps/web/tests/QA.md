# Website QA

How the jobs site is tested, organised the way a small QA team would run it. Every test drives a real
browser like a visitor would; none of them check internals.

## Roles

- **Architect** owns the test design: one fixture site built with the real crawler indexer and the real site
  build (`ui/fixture.ts`), built once per run and served the way GitHub Pages serves it (`ui/global-setup.ts`),
  and shared helpers (`ui/browser.ts`). Every page a test opens records script errors, console errors and
  every request, and each test ends with `clean()`: no errors, no request to any other host, and no
  job-board text ever ran as code.
- **Lead QA** owns coverage (the matrix below) and the release gate: nothing deploys unless the whole suite
  passes, and every deploy is followed by a live check of the real site. A bug found by hand gets a test
  first, then the fix.

## Layers

| Layer | Where | When it runs | Blocks deploy? |
|---|---|---|---|
| Unit (rules, parsing, escaping, CSV) | `tests/*.test.ts` | every check, every push | yes |
| UI, Chromium | `tests/ui/*.test.ts`, `tests/e2e.test.ts` | `npm run check`, every push + nightly in `jobs-site.yml` | yes |
| UI, Firefox + WebKit (Safari), with screenshots | same files, `UI_BROWSER=firefox\|webkit` | `site-ui.yml` on push | no (red check on the commit) |
| Live site | `tests/live/live.test.ts` | right after every deploy and every night | the run turns red |

## Coverage matrix

| Area | What is checked | File |
|---|---|---|
| Jobs list | loads all US + remote jobs, the newest first (up to two weeks, at most about 40,000; filters work on those while older ones load), 50 per page, "Show more" ends hidden; filters in order Workplace, Posted, Level, Category, Role, City (smaller text than the job titles); Category and City show 5 until "Show all"; type any role (whole-word title match, in the URL as `role=`), top 3 roles as boxes; label and count line up in a "Roles" column | `ui/jobs-list` |
| Search | narrows while typing; everyday and Spanish job names find the employers' titles (`search-words.test.ts`); title, company, city; empty state | `ui/jobs-list` |
| Search by skill | "forklift", "bls" find jobs asking for it; "Asks for …" note; title matches first | `ui/skill-search`, `skills.test.ts` |
| Save, hide and plain words | star saves to My jobs and takes off again; × hides one job with Undo in place, kept after reload, "Show it again"; hiding skips no job on the next page; 44 px buttons and no sideways scroll on a phone; "4 of 6 skills" only with a resume; a typed sentence offers its filters, Enter, or a link with the sentence in it, uses them when the words find nothing, or when the filters are sure and find more (then "Search the words instead" goes back); "near me" uses the resume's city or asks for one; a big employer that isn't listed links to its own careers page | `ui/row-actions`, `plain-search.test.ts` |
| Saved profile refresh | old profiles gain new dictionary skills once; licenses first in fit gaps | `skills.test.ts` |
| Filters | field, workplace, level, type, place, posted (24h, 3 days, week, month; "Last 3 days" quick chip), pay: narrow, live counts match, chips remove, "Clear all" keeps sort; clearing brings back the first list, order and numbers | `ui/jobs-list` |
| No experience | "No experience" quick button and the box under Level show only postings that say no experience is needed or ask for 0 years, never senior or lead titles; in the link (`noexp=1`), chip, reload, job page line, plain search ("with no experience") | `ui/jobs-list`, `batch15.test.ts`, `plain-search.test.ts`, core `pay-years-wording.test.ts` |
| Degree filter | "Degree" group (No degree required / Associate / Bachelor's / Master's / PhD) shows jobs asking for that degree or less, says so in the group; postings whose degree can't be read (or that offer "or equivalent experience") stay under a labeled box, hidden only if unticked; in the link (`degree=`, `degreeunk=0`), chip, reload | `ui/jobs-list`, `batch15.test.ts`, core `degree.test.ts` |
| State search | type in the State filter ("tex", "TX") to narrow the 51 boxes; ticks kept while hidden; Enter ticks the only match; works on a phone; first-visit picker is a type-ahead box that takes a name, code or unique part and explains when none fits | `ui/jobs-list`, `states.test.ts` |
| Sort | highest pay, newest, relevant spreads companies | `ui/jobs-list` |
| URL state | reload and shared links restore the view; junk in the URL is harmless | `ui/jobs-list` |
| Spanish page | /es/ from the footer: each link's count is what the list shows, the search box finds jobs, `lang` is es | `ui/site` |
| City and theme pages | /jobs/in/<city>/, /jobs/remote/, /jobs/part-time/, /jobs/no-experience/, /jobs/no-degree/, /jobs/internships/ and their cities: title and count match the filter link on the page, city pages link to that city's other pages, home links them under Popular (`landing.test.ts`, `ui/city-pages.test.ts`) |
| Jobs by state | State filter (a scrolling list of all states with live counts, in the link as `state=TX`): count, chips and every row follow, the link restores it, "Also show remote jobs" is one setting shared with City; /jobs/<state>/ pages (e.g. /jobs/texas/) state on-site/hybrid and remote counts that add up to the total, a job naming several states counts in each, remote US jobs naming no state are counted apart and linked, "Filter all" opens the list with the same count; /states/ index; unit: link parsing, matching, counts, page counts, a role can't take a state's path ; first visit asks "Where do you want to work?" (a state, or a city with towns within 25 miles) once (phone-friendly native picker, "Not now", not shown on a link that already has a search) | `ui/jobs-list`, `states.test.ts` |
| City box, region | any US city by typing, unknown city message, "also remote", "Everywhere" | `ui/jobs-list` |
| Help me search | steps, live count, back keeps answers, skip, city add, close by × and Escape | `ui/guide` |
| Job page | facts, excerpt, safe apply link, Share (share sheet or copied link, the job's own address only), company link, save / applied toggle and persistence, bad id, closed job, network failure | `ui/job-page` |
| Resume | "Save and see matches" goes straight to the list sorted by "Best match" (offered only with a resume, ordered by match score); PDF read in the browser; bad, scanned, huge PDF and short paste rejected with a reason; edit titles, skills, years, place, states, remote; the list then starts around that place (25, 50 or 100 miles, until there are 20 jobs), and the city is in no request (`near-home.test.ts`); states are a checkbox grid with full names (stored as two-letter codes); location read from the resume's header line only (US or Canadian province); skills grouped by Skills list / experience / projects; Education parsed and editable; CV-style headers and a "Curriculum Vitae" title line | `ui/resume`, core `parse-resume.test.ts` |
| Start a resume, interview prep, follow-up | No resume: a short form builds one from typed words only (a half-filled job or missing name keeps the form and says why); job page practice questions (labeled as practice; standard + one per posting skill or theme) with a "Real interview questions for <Company> on Glassdoor" link (new tab, noopener noreferrer, never fetched), each with the person's own line that names that skill, verbatim, open when the job is an Interview; My jobs "Follow up" only on jobs applied to 7+ days ago, note from the saved job and name | `ui/helpers`, `prep.test.ts`, core `start-resume.test.ts` |
| Same job in many places | a company's job with the same title in many cities takes one row, "Same job in N more places" lists the rest and puts them away, saving works on them, the total still counts each opening, pages count different jobs; landing pages say it in plain text | `ui/fold`, `fold.test.ts` |
| Matching | list ranked, fit % and reasons on the job page | `ui/resume` |
| Job keywords | with a resume: missing keywords (the extension's scan); tapping one asks where it was used (roles/projects, likeliest preselected), refuses an unfinished line, adds the saved line and rescans | `ui/edge-cases` |
| Tailored resume | one-page PDF download, file name, only the resume's own lines, missing dates asked for (never made up; a missing summary is only a tip), year-only dates kept; each section (Education, Certifications, Clubs, Volunteering, ...) under the resume's own heading and order, never merged | `ui/resume`, `tailor.test.ts`, core `resume-sections` |
| Cover letter | built after a tailored resume passes; greeting/name/contact from the resume, at most 3 bullets copied verbatim, one-page PDF + file name, edits go into the downloaded PDF | `ui/resume`, core `cover-letter.test.ts` |
| Fill with extension | only on jobs whose form the extension fills (Greenhouse, Lever, Ashby; BambooHR, JazzHR, Breezy, Recruitee and Teamtailor with the popup step); a note and an about link without the extension; the button once the extension marks the page (before or after it draws), naming only the job id; a status line for the extension to write; on the live site a real Greenhouse/Lever/Ashby job shows the note. The extension side (opens the company form, fills it, attaches the tailored resume, tells the page nothing about the person) is the extension's own end-to-end test | `ui/job-page`, `live`, extension `e2e.test.ts` |
| Continue with Google | only when GOOGLE_CLIENT_ID is set: Add my resume shows "Continue with Google"; Google's script loads only after the press; name and email fill blanks only, kept in this browser; privacy page gains a "Continue with Google" section; other pages' policy never allows Google (tests/ui/google.test.ts) |
| Job fit report (/lab/) | sample mission runs all 12 agents to the verdict and report; swarm table, proven-optimum badge, Pareto plot, evidence heatmap pairings, validator pass, Submit disabled, questions left to the person; page script under 60 KB (engine loads after paint); no sideways scroll on a phone; one-page PDF and trace download; job-page button and site links open the job; LinkedIn, unknown and malformed links explained, never fetched from the employer; hostile pasted text never runs. Engine: verbatim lines only, exact search beats every strategy that fits and its incremental score equals the real one, Hungarian pairing equals brute force, seeded bootstrap, years from role dates, license found in certifications, director skips walls and off-field jobs, own-resume answers not guessed, pay lines not treated as requirements, critic never re-asks a line, optimizer cuts big resumes and keeps forced lines. On-device model (when built): switch shown, every model and runtime file checked against hashes built into the page, evidence panel and model card switch to MiniLM, tokenizer matches Hugging Face ids. Matcher: grouped cross-validation, conformal cut-offs keep their promise, AUC/reliability exact, unsure pairings left to the person; brute-force check of the optimum; robustness and load-bearing lines are on the page. A bad link shows an alert, greys the old mission, marks the field invalid and offers paste. Cut-offs set per requirement and checked held out; proven-on-page count (default → tailored) leads the report; "Your call" buttons change the proven count; skills-list rule (not for years or implied skills); paste without a location is flagged, not skipped. Model card AUC by kind of non-proof line and top-1; paste intake drops titles/taglines and work-authorization lines, counts lab tools; "why" answer is the letter body; vocab pinned; a dead worker is replaced. Model run is "Review first" with suggestions under "Your call" (model's calls gated on held-out precision of the cited line); prose paste split into sentences; constrained fit is optimal. Entailment model (when built): switch shown, ?model=nli runs it, evidence pill says DeBERTa NLI, Unigram tokenizer matches Hugging Face ids, ORT-Web scores match build-time scores, its calls clear the precision bar, proven pairs were read by the model. Arena: 12 bots and beams around the boss, boss bar at 0% and visor blue when done, bots carry 2-3 word labels; "Your call" and the PDF button sit under the verdict; evidence matrix shows 5 rows until "Show all"; report leads with missing keywords and requirements (Copy buttons), risk, odds and posting date; swarm is a 3-column scoreboard; saved jobs as a source, "Compare all saved" table (closed jobs marked) with Run | `ui/lab`, `lab.test.ts`, `lab-model.test.ts` |
| Mission control: adding keywords | tap a missing keyword → "Where did you use it?" with an example line → Add → Retry: no longer missing, its line (or skill) is in "Your new resume"; mark a line Proof in "Your call" → Rewrite my resume runs again and keeps that line; with keywords missing, fit is under 100 and Blade names what's missing instead of "strong match" |
| Delete my data | clears resume, profile and saved jobs | `ui/resume` |
| My jobs (saved) | empty state, groups, move to applied then interview, stage counts, remove, CSV quoting and formula safety | `ui/saved` |
| My jobs after applying | interview → thank-you note (job and name only, a [bracket] for the detail) → offer (congratulation, stage count); "Not selected" folds the job away with a similar-jobs link; Undo after any move or Remove puts the job back as it was; the applied day is kept and exported as "Applied on"; "Back to Applied" puts a wrong tap right; after a move the keyboard stays with the job (or on Undo); restoring an older backup leaves newer stages alone and asks before replacing a different resume; rows wrap on a phone | `ui/stages`, `web.test.ts`, `prep.test.ts` |
| Job page: referral and stage | folded "Ask for a referral" note from the title, company, posting link and the person's name, with Copy; marking applied keeps My jobs notes; past Applied the page shows the stage as a link to My jobs (no toggle that would undo it), and the jobs list marks it; a page drawn before the job moved (another tab, or back from the Back button with the back/forward cache on) shows and saves the stage as it is now; taking a job with notes off the list asks first | `ui/stages` |
| Resume: edit, quick fixes, PDF | quick fixes list the person's own lines (never new wording), a tap opens the form at that box, Done re-checks; "Download PDF" gives the whole resume (read back in the test); a saved resume edits in place and keeps the choices made on the review form; an unfinished edit keeps the form; a line starting with a minus sign or star survives an edit letter for letter; "Remove this job"; a resume changed on another page is shown, never saved over (resume page and keyword add); no sideways scroll on a phone; a keyword added on a job page counts in the match here and on the list | `ui/resume-kit`, `ui/edge-cases`, `profile-edit.test.ts`, core `start-resume`, `resume-tips`, `full-resume` |
| Easier to use | quick filters (one row to swipe on a phone; keyboard focus stays on the button), folded filter groups, last search remembered + Start over, page number in the link (reload and Back), new since last visit, job page summary line and main buttons, pay marked "commission only" when the posting says so (`ui/job-page`, core `commission.test.ts`), resume check sample button and step bar | `ui/easier`, `ui/site`, `ui/jobs-list` |
| Simple home, swipes, picking up again | before a search: one search box, one resume button, the questions link, no filters; typing never moves the box; the "where?" question only after a search that names no place; swipe right saves, left hides with Undo, scrolling and edge swipes left alone; last opened jobs without hidden or applied ones; same page of the last search that day only | `ui/simple-home` |
| Reviewer's 15 | saved searches, hide company + show again, Viewed mark, Visa & degree filter in the link, My jobs notes + .ics + backup/restore; unit: posting flags, synonyms, index columns, Word resume | `ui/easier`, `batch15` |
| Static job pages (/j/<id>/) | newest 3000 dated US jobs: h1, JobPosting JSON-LD, link to the full job page, no script injection | `ui/easier` |
| My jobs history | job page: same title at the company already applied to under another listing warns above Apply, other applications there mentioned, LinkedIn people link (new tab, never fetched); My jobs: saved jobs no longer listed are marked only when both index files loaded, never by asking for single jobs; interviews per application and per role from 10 applications; a note being typed survives the list redrawing | `ui/history`, `history.test.ts` |
| Distance around a city | a typed city includes towns within 25 miles, a town with no jobs finds its neighbours, the link restores it, a failed download keeps the city itself; miles, spellings and counts | `jobs-list.test.ts`, `near.test.ts` |
| Jobs abroad with no country named | text, employer's other jobs and BambooHR regions move them to "Everywhere"; any US sign keeps them | `abroad.test.ts` |
| Data other programs read | index.json row order and version, list.json and list-older.json holding the same jobs, fields of `/d/<id>.json` and the zipped packs `/d/<last 3 of id>.gz` holding the same, robots.txt rules for the bot and everyone else | `data-contract.test.ts` |
| Every page | one h1, title, `lang`, no sideways scroll at desktop and phone size, screenshots | `ui/site` |
| Accessibility | axe-core WCAG 2.1 AA, serious + critical, every page with and without a resume, and the dialog | `ui/site` |
| Keyboard | search, reach a job, open, save, visible focus | `ui/site` |
| Phone | filters fold behind a button | `ui/site` |
| Storage blocked | the site still works with no localStorage | `ui/site` |
| Links | every internal link answers 200 | `ui/site` |
| Site icon | every page links the SVG, ICO and Apple touch icon; the SVG uses the header logo's flat blue square and white triangle; all three answer on the live site | `ui/site`, `live` |
| Legal text | the privacy page names both hosts that see requests (Cloudflare, GitHub Pages) and has an extension section (what it stores, every request it makes, what a job page learns) | `ui/site` |
| Security | hostile job text never runs on any page; `javascript:` links neutralised | `e2e.test.ts`, every `clean()` |
| Feedback | header link opens /feedback/; sending thanks at once and goes in the background, or as a plain form post if that fails; the link is in the phone menu; the privacy page has a feedback section | `ui/site` |
| Privacy | nothing goes to other hosts; the list never fetches per-job files | every `clean()`, `ui/jobs-list` |

## Running

```sh
npm run check                                   # everything for changed workspaces, Chromium UI included
cd apps/web && npx vitest run tests/ui          # just the UI suite (~40 s)
UI_BROWSER=firefox npx vitest run tests/ui      # needs `npx playwright install firefox` (CI does this)
UI_SCREENS=/tmp/shots npx vitest run tests/ui/site.test.ts   # screenshots of every page
LIVE_URL=https://applypilot.kevinvtran.dev npx vitest run -c vitest.live.config.ts
```

## Bugs this suite found (Dec 10 2026)

- "Show more roles (0 remaining)" stayed on screen after every job was shown: `.btn` overrode the `hidden`
  attribute. Fixed site-wide with `[hidden] { display: none !important }`.
- Filter counts and company counts were below the 4.5:1 contrast minimum.
- Pressing Save or "I applied" with the keyboard lost focus (the buttons were redrawn); focus now returns.
