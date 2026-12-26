# 425: one row for one job, also when the title names the town

Found on Dec 26 2026 by counting the rows of the live list by employer.

- **The town in the title** (`apps/web/src/row-title.ts`, used by `rowOf` in `shared.ts`). Rows were joined when an employer's titles were letter for letter
  the same. "Line Cook - Weslaco Chili's" and "Line Cook - Lowell Chili's" were not, so one chain took 302 rows, Dollar General's store managers 299 and
  Starbucks' shift supervisors 114. The job's own town and state, "Store# 06491, ...", "#33", "Department 301" and a leading "6016-08" no longer count. The
  row still shows the first job's own title. 1,181 groups, about 4,500 rows fewer of 258,252; the 110 largest and every 23rd of the rest were read, all right.
- A town counts only where it stands as a place: after a dash, comma, bracket or "of", or at the title's end. "Mobile Phlebotomist" in Mobile and "Reading Teacher"
  in Reading stay whole. Shifts, grades, levels and brands stay, so those jobs keep a row each.
- Worked out on the visitor's device from what the list already holds: about 0.1 second for 359,000 jobs on a computer, in steps, and nothing more to load.
- **Left alone**: titles that differ in a comma or a capital (about 2,000 rows), "Courier/DOT-2" (a posting's number looks like a level), and Vanguard-IP's fields of law.
- **From the first run of `one-title`**: recreation assistants (admin) are hospitality, residential shift supervisors healthcare, "Housekeeper-Full time"
  (no space before the dash) entry level. The 60 pays that stood out most look like what the employer wrote
  (executives, commission jobs); only the electrician fixed in 424 was plainly wrong.
