# 367: first jobs are entry level, and an unknown level is not shown

Found by reading 26 live job pages on a phone screen: a dishwasher, a deli clerk and a cashier each said "Mid level". Two
thirds of all jobs are "mid" only because nothing says otherwise, and the Entry level button on the home page missed them.

- `isStarter` in `apps/crawler/src/classify.ts` lists work that people start with no experience, license or degree. Such a
  job is entry level when its posting asks for no years. On the crawl of December 25 that is about 15,300 of 18,360: 1,134
  already said no experience is needed, 1,075 ask for years and stay, and a few hundred want "prior experience" and stay.
- Not in the list on purpose: servers, cooks, receptionists, guards, drivers, home health aides. Many ask for a license or
  time in the work.
- The job page shows a level only when the title or the years asked say one (`levelSaid`). The filter reads "Mid level or
  not stated".
