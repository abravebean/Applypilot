# 397: federal government jobs from USAJOBS

Kevin asked for more real jobs and got the free key (Dec 26 2026). Only the search API with that key is read
(`apps/crawler/src/sources/usajobs.ts`), one board of about 150 agencies, some 37 requests a crawl.

- **robots.txt.** `data.usajobs.gov` closes everything to crawlers. USAJOBS gives out keys for this very use, and its terms allow showing the
  announcements elsewhere, so the key counts as its yes, for this API only. Without the two secrets nothing there is asked. The open feed
  of old announcements (`historicjoa`), which needs no key, stays off limits.
- **Key and email** go to `data.usajobs.gov` only, as headers, never after a redirect. Errors are written anew without what the server answered.
- **Which jobs.** Those whose hiring path says "public", opened in the last 60 days, still open, paid. Announcements for people already in the
  government, veterans or military spouses only are left out. So are (Dec 26, after reading 40 of the live pages) the military's "public notice
  flyers", which say themselves that "there may or may not be actual vacancies", and posts only open to serving Public Health Service officers.
- **Employer.** The agency, or its department where nobody knows the office ("Commander, Navy Installations Command", "Office of the Secretary").
  The office stays in the text.
- **Text.** About 5,000 letters of up to 20,000: every part is shortened at a sentence, since the site has little room left for texts. VA's rules about
  student loans ("one to five years") are left out, because they read like years asked. Grades and bonuses go from titles.
  Sentences that thousands of announcements share about applying (accepted IDs, transcripts, what counts as experience) go too, so the duties fit in.
- **Kind of work.** The government's own job series decides (`apps/web/src/federal.ts`), except for series that hold all sorts of work.
- **Search.** Agencies' names don't say "federal", so their jobs carry a mark (`FEDERAL`, a bit in the `offers` column).
- **What its terms ask**: USAJOBS is named as the source, the button opens the official announcement, and the About and bot pages say there is no endorsement.
