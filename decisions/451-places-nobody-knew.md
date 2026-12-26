# 451: Places no town list has

All 1,788 place names on the live list that no town list has were printed, and the 740 rows where a posting's own lines
or title disagree with what is shown were read (`said-and-shown` seed 8, `title-and-shown` seed 4).

- 184 air bases, townships, parts of cities and misspelled towns are now placed at the town beside them
  (`apps/web/data/more-places.json`), so a search by distance finds their jobs. The name on the page stays the employer's.
- A title's town counts when its state is written in full ("Stuart's Draft, Virginia" on a job listed in Chattanooga). Old and
  new were compared on every live job: 45 changed, and the wrong ones ("Pro Trainer, Pennsylvania", the Fairfax part of Los Angeles) are left out.
- **Left on purpose**: a town in a state that has none of that name ("Charlotte, SC", "Hickory, TN"). Either half may be the slip.
  National parks, shops and clinics named as a place keep their own name and no distance.
