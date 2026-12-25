# Job files without legal notices

On Dec 25, 2026 the packs of 465,000 jobs were 733 MB and the whole site 1,005 MB; GitHub Pages has taken 1,050 MB. The next
crawls add jobs, and a site that is too large can't be published at all.

`packText` (`apps/web/src/pack-text.ts`) leaves two things out of a job's file, after everything a job says about itself was read
from the full text:

- sentences that are only an equal-opportunity or accommodation notice (12 MB). One that also names a visa, a license, a
  background check or pay stays. The job page never showed them.
- of a job abroad, all after the first 2,000 characters (75 MB). The site is made for jobs in the US; a posting abroad still shows
  its excerpt and its link.

Tried and not worth it: stronger zip programs (2%). Not possible: storing an employer's repeated text once, because the store's
extension and the private bot read each job's whole text from its pack. The build now warns when the packs outgrow their limit.
