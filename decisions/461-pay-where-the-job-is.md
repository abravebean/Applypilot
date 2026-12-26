# Pay where the job is

Dec 26 2026. Kevin: find wrong or misleading jobs. 33,700 live postings give more than one pay range; in some, each range belongs to a state or a city.

- The job's own town beats its state, and both beat the first range written (`apps/web/src/pay-here.ts`).
- A range counts as a place's only when its label says nothing but places and pay. "Outside of Ohio", "Level II" and "excluding" leave the pay as it was.
- Two ranges for the same place, a job in two states, a place no list knows, and a board's own pay field also leave it as it was.
- Ranges per level, specialty or license ("LPN $27 - $29, RN $38 - $41") are not touched: which one a reader would get isn't known.
- Old and new were compared on all live jobs with one state: 116 changed, up to two per employer were read; one employer was wrong (New York City and Purchase, NY) and is now left alone.
