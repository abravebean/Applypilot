# A job system that is down, pools with no opening, and "remote" by a tick box

Found by reading the Dec 25 crawl's log and its new jobs, then comparing old and new answers on every job.

**A job system that is down.** Gem answered 503 all night, and each of 569 employers was put off as if its own board were
broken. 502, 503 and 504 now count as "not reached", like a rate limit: the board keeps its jobs and is asked again next
run. When one host that serves every employer of a system fails five times in a row, the crawl rests ten minutes and asks
once more, up to six times, then leaves the system for the next run (`PoliteHttp`).

**No opening now.** Adjunct and applicant pools, "building a pipeline of … for roles that may become available" and
"this is a general application" are no job to get (`open.ts`). A nurse's float pool and a recruiter who builds pipelines are.

**Remote.** Boards tick "remote" for teachers, nurses, therapists, plant and site staff and drivers. When the job names a
town and a long text never speaks of remote work, home, telehealth or travel, it is on-site in that town (`boundToPlace` in
`classify.ts`). A short text proves nothing, so the board's word stands there.

**Abroad.** "Graphic Designer (LATAM)" lives there. "Sales Manager, LATAM" may sell there from here, so sales, account,
customer and manager titles stay.

**Checks in three parts.** `check.yml` runs core with crawler and web, the extension and the runner side by side; `check`
is the one answer for the three and fails when a workspace is in none of them.
