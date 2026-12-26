# 410: years that were only a wish, garbled names, blank templates

Found on Dec 26 2026 by reading 80 live job pages and by looking through all 381,000 jobs for wrong letters and odd titles.

- **Years** (`WISHED_IN_THE_END` in `packages/core/src/discovery/normalize.ts`): "One year of customer service, sales and/or leasing is preferred but not
  required" and "1–2 years in home care, hospice, or healthcare (preferred)" ask for nothing. 191 jobs changed, one line of each employer read.
  "3+ years in banking, entertainment industry preferred but not required" still asks for 3: there only the industry is a wish.
- **Only for people abroad** (`OUTSIDE_US` in `apps/web/src/live-in.ts`): "Location: Open to freelancers based outside the U.S." leaves the US list.
  "In our office, or remote: open to people based outside the US" stays, since it is open to people here too.
- **Letters read in the wrong alphabet** were put right in postings only. Now in employers' names and titles too (`rightLetters` in crawler `readable.ts`).
- **Lines run together** (`RUN_ON` in crawler `readable.ts`): "New Grads Welcome 3K Hire On BonusThe Staff Nurse is". A break comes back only before words
  that open a line and go on as one, so "SentinelOne", "OpenShift" and "DailyPay" stay whole.
- **One endless line** (`asList` in crawler `readable.ts`, `SO_LITTLE` in `apps/web/src/posting-text.ts`): 72 postings, mostly Sam's Club and Walmart, hold
  every duty in one line of thousands of letters with no full stop. It becomes a list, and a page never again shows only "Job type: full time" above it.
- **Blank templates** ("Security Officer - TEMPLATE", `TEMPLATE_TITLE` in crawler `open.ts`) are no jobs.
- **Left alone**: "Evergreen" and "Confidential" in a title (they are real jobs), and "Copy", "Sample" and "Draft", which are nearly always the work itself.
