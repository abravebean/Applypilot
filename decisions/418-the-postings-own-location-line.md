# 418: the posting's own location line

Found on Dec 26 2026 by comparing 65,702 live jobs with the lines their own text labels (`said-and-shown`, seed 7).

- **On-site** (`lineSettles` in crawler `classify.ts`): "Location: Salt Lake City, Utah (on-site)" beats a board that says remote, even where the company calls
  itself remote-first further down, and "100% onsite in Temple, TX" or "5 days in-office" beats one that says hybrid. "In office 3 days a week" is hybrid.
  A plain "(In-Person)" does not beat a board's hybrid: several such texts speak of a hybrid week too.
- **Towns** (`asPosted` in `apps/web/src/place.ts`): "Washington, D.C." with its dots is read, and "Portland, OR | Type: Full-time" up to the label. A line that
  lists several towns still settles nothing.
- **Left alone**: "Remote or hybrid" shown as the board has it, "open to remote" on an on-site job, unit-less pay ("$48-$55").

Checked: old and new code compared on the 220,430 US and remote jobs whose text names a location: 12 changed how the work is done and 8 their place, all read. "DC" and
"Washington, DC" stood side by side in four of them; they are one place now.
