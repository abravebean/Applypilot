# 371: jobs are compared with their own "Location:" and "Pay:" lines

110,000 jobs were compared, as the site shows them, with the lines their own text labels.

- **Hybrid**: a "Location:" or "Work type:" line that says hybrid beats a board that says nothing (`lineSaysHybrid` in
  classify.ts). "Hybrid optional", "Onsite/Hybrid", "after probation" and work done with the hands stay on-site.
- **Pay**: when the whole text gives no pay, its pay line is read by itself (`payOnItsLine` in pay.ts), because a bonus above it
  or "per week" below it is about something else. A unit the line names still stands: "$36 - $40 per year" is not turned into hours.
- **Towns**: a job whose board names only a state or a department takes the towns, four at most, of its one "Location:" line
  (`townsOnLine` in place-words.ts). Not from lines about an area or remote work, and not "New York" alone, which may be the state.
- **Left alone**: employers that name another town nearby, another title for the same work, or contradict themselves on hours.
- The comparison stays as a check to run again: `said-and-shown` in the skill `read-as-visitor`.
