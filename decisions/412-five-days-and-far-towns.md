# 412: five days in the office, and towns far apart

Found on Dec 26 2026 by comparing 87,198 live jobs with the lines their own text labels (`said-and-shown`, seed 6), then old and new code on all 381,219.

- **Five days** (`allWeekHere` in crawler `classify.ts`): 127 jobs a board calls hybrid say "5 days a week in office", "on-site, five days a week". They are
  on-site. A range ("4-5 days"), the first weeks, "some roles", five days a month and lunches five days a week change nothing.
- **Towns** (`asPosted` in `apps/web/src/place.ts`): 98 jobs whose "Location:" line names one town over 50 miles from the board's now show both, with the
  board's first, as was already done across state lines. Where the title names the text's town too, that one leads ("Direct Support Professional - Grand
  Junction" stood in Fort Collins). States written out ("Kildeer, Illinois 60047") are read. Neighbouring towns stay as the board has them.
- **Pay** (`pay.ts`): "Start at $21.00", "$36.30 ++ per hour", "$20-27 salary/per hour", "$35.39 plus a shift differential", "$115,000,00".
- **Left alone**: "Remote or hybrid" jobs shown as remote (both are offered), pay by the billable hour, by two weeks or by the day.
