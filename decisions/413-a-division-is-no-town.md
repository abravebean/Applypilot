# 413: a division is no town

Found on Dec 26 2026 by comparing 352,824 listed jobs with their own titles (`title-and-shown`, seed 3).

- **Security officers in DC** (`A_TEAM` in `apps/web/src/home-state.ts`): "Court Security Officer, Syracuse, NY" stood in Washington, DC. Its board gives
  "Federal Services Division" as the place. The site learns where an employer's places are from its other postings, and one of those named Washington, so
  the division became a town there. A division, department or business unit is no longer learned as a town, and the title's own town shows again.
- **A town in the wrong state** (`asPosted` in `place.ts`): "Charlotte, IA" on "… | Charlotte, NC / Houston, TX". When the title names two towns or more and
  one has the board's town in another state, the title is right. With one town in the title both show, as before.
- **Titles**: "100% onsite" and "- US Hybrid" settle where the work is. "In-Home Night Nurse" is a night job: "home night" was read as "home at night".
- **Left alone**: nurse anesthetists at the VA stay entry level. Their postings say "entry grade level; no experience is required".
- A browser test failed once because it read a company page before the page had its name. It waits for that now.

Checked: old and new code compared on all 403,663 US and remote jobs in the newest crawl: 39 changed place, all read, all right.
