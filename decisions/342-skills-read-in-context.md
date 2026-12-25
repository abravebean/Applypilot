# A skill's word counts only where the posting means the skill

"EPIC experience" in a shop is no hospital software, "EMT" on an electrician's job is pipe, and "zoning" on a shop floor keeps
shelves tidy. `NOT_WHEN` (`packages/core/src/ranking/skills.ts`) can now also ask the whole posting: `needs` names words it must
use, `unless` words it must not. Both are asked only of a posting, never of a resume or a line read alone, so a skill a person
lists is never dropped.

Measured on 60,000 postings of December 25, reading the old and the new skills side by side: 2,934 false skills gone, none
added, 4 jobs left without any. The ones to keep an eye on: "corrective action" is quality work (CAPA) only beside a root cause, a
nonconformity or a quality system.
