# The employers people search for by name

On Dec 25, 2026 a search for Target, Starbucks, CVS, Lowe's, FedEx or Boeing found nothing: their job systems (mostly Workday)
limit or refuse robots, and the site doesn't work around that. Their own careers sites are another matter: 200 were tried, and 62
allow their job pages in robots.txt, list them in a sitemap, and give each job's text, places and posting day in the page for
search engines to read. They are in `WELL_KNOWN` (`apps/crawler/src/employer-sites.ts`), with the reasons the others are left out.

- **At most 1,200 US jobs each** (`most`; 5,000 since decision 569), a steady pick by the hash of the job's number, so all towns get some and the same jobs
  stay from day to day. All of Compass Group's 14,700 or CVS's 13,800 would crowd out the rest, and the site has a size limit.
- **A page every two seconds**, four where the site answered 403 after some 40 pages. A 403 or 429 ends the visit, as before.
- **"Posted today" is not believed at first** (`sitePostedAt`): many sites put today's date on every job that changed. In the first
  week of reading a site a day of today or yesterday is no date; later a job's day never moves later.
- **A sitemap that stops at the newest jobs** (Walgreens at 500, Allied Universal at 10,000) can't say a job is closed:
  `newestOnly` keeps such jobs until they are 10 days unseen.
- The note "Jobs at X aren't listed here" (`apps/web/src/elsewhere.ts`) goes by itself once X has jobs on the list.
- **Walmart and Disney** (added right after) give no schema.org data, but the same facts in a form of their own: `read` names the
  reader for such a site (`apps/crawler/src/sources/site-data.ts`). Ross was tried too: 20 of 26 posting days were months old.
