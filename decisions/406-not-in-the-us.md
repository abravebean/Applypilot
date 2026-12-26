# 406: jobs abroad on the US list, and pay lines passed by

Found on Dec 26 2026 by reading every place on the live list whose country no reader knew (650 of them), and every "Compensation:" line that
shows no pay.

- **Jobs abroad** (`FAR_PLACES`, `TITLE_CANADA`, `soundsAbroad` in `apps/web/src/abroad.ts`): "Frankston, Victoria", "Wallingford" and "Westport"
  stayed on the US list because one "equal opportunity employer" or a "$" counted as proof of the US. Now the posting's words are weighed: British
  spelling, pounds and terms such as "bank holidays" against our states and "United States". 401(k), W-2 and the like still settle it for the US.
- A job that says only "Remote" goes only when it names terms of work nobody has here ("annual leave", "per annum") and has not one word of ours.
  A company in Europe may well hire here, so anything less keeps the job.
- **Ladders and attics** (`bodyWork` in crawler `classify.ts`): a job a board calls remote, whose text asks to climb ladders or lift 50 pounds and
  never says remote, is on-site in its town. Sales, managers' and office titles are left out: they lift a box now and then.
- **Pay**: the dash that starts a list line is no "to" ("$25 per hour", then "- $500 bonus"). "$29-$25 Hourly" is read. "$26-429 per hour" takes
  the range the text gives again below. "$16.00 hour" is read. "Per other" is no hour's pay where the posting pays by the visit, mile or half day.
- **Left alone**: pay by the point, visit or course; ranges five times as wide as they start when nothing else is said; 3,000 jobs that say only "Remote".
