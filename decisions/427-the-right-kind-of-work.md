# 427: the right kind of work

Found on Dec 26 2026 by reading 3,000 random live titles, by kind of work, the ones under "Other" first. Old and new were compared on every live job and all changes read: about 1,000 moved.

- **Someone who helps run a place works there** (`besideTheBoss` in `classify.ts`). "Assistant Cafe Manager", "Assistant Fitness Manager" and "Assistant Clinic Manager" stood
  under office work because of the word "Assistant" (about 500 jobs). The title is read again without that word. When the rest names no work, the job stays where it was.
- **Words that mean something else beside others** (`last-look.ts`): a sportsbook's "Ticket Writer" is no writer, a "PLC Controller" no accountant, a UI engineer writes software,
  "Equity Research" is finance, "Research Engineer, Post-Training" is machine learning.
- **From "Other" to their own kind**: gas station, casino and buffet attendants, stockers, bank "Branch Ambassadors", package handlers, shelter staff, domestic violence advocates.
- **Places**: "Barcelona, CT, ES", "Mannheim, BW, DE" and "WA, AU" are abroad (`REGION_THEN_COUNTRY` in `places.ts`), about 55 jobs. The crawler writes such places out now, but
  what it saved before stays until each job is read again, so the reader of places knows them too.
- **Left alone**: "Assistant Program Director" and "Assistant Shift Supervisor" stay under office work, because their titles don't say where they work. "Supervisor", "Team Lead", "Intern",
  pastors and the like stay under "Other".
