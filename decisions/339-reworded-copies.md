# Reworded copies of an employer's own post leave the list

Job sites such as Jobgether repost remote jobs without naming the employer. `repostedElsewhere` (`apps/web/src/same-row.ts`)
used to need the same title and the same pay range. Now the same title and much the same words are enough: the share of the
copy's words, rare ones counting more, that the employer's text has too.

Measured on the crawl of December 25: 1,890 posts name no employer, 867 share a title with a named employer's post. Unrelated
texts score 0.08 in the middle and 0.19 at the 97th percentile, real copies 0.4 to 0.8. A copy goes at 0.42 when no second
employer comes within 0.1. A copy tied to a town goes only for a post in that town. A site's own repeats of one remote job
under several cities become one row.

On the whole build this takes 587 posts off the list instead of 344, in under two seconds, and drops none the old rule kept out.
