# Filters for benefits and for people with a record (PR 391, Dec 26 2026)

- Three boxes: health insurance, a 401(k) or pension (both under Pay & benefits), and "Considers people with a record" (More filters, Applying). In the link: `?offers=health,retirement,record`; a job must say all that are picked.
- Read strictly from the posting (core `discovery/benefits.ts`). Tried on 1,182 real postings: health on 562, a retirement plan on 500, a record on 27. A biller of medical insurance or "interns are not eligible" doesn't count.
- "Criminal history will be considered" is a warning, not a welcome: the people must be what is considered.
- `flags` had one safe bit left, so offers have a column of their own in the list files (`OFFER` in shared.ts). It has room for more, and older files without it still read.
- Job pages say what hourly pay comes to in a year and yearly pay by the hour, at 40 hours a week. Left out for part-time, per diem and seasonal jobs, and where pay isn't all base.
