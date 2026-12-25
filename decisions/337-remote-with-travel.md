# "Fully remote, with 100% travel"

Some employers call a job remote because it has no office: roof inspectors, solar and generator technicians, nurses who give
infusions at home. Someone who picks "Remote" on the site wants to work from home, so these show as on-site in their town.

- **By title and text** (`isHandsOn` in `classify.ts`): more titles count as work done by hand, and a sentence that says remote
  and travel in one breath no longer keeps them remote (`OUT_OF_A_TRUCK`). Words about the health plan ("virtual visits") count
  only for care jobs, where they are about the work.
- **Stay remote**: farm survey takers of the state agriculture departments, who call from home between visits; and any hands-on
  job that plainly says it is a remote position and speaks of no travel.
- **Lead teachers** (`LEAD_TEACHER`): in a daycare the lead teacher is the teacher of the room. "Lead Teacher Supervisor" and
  "Director/Lead Teacher" still lead.
- **"Town, County, United States"** becomes the town and its state only when our list knows one likely state for the town and the
  second word is no town or state itself (`withoutCountry` in `place-words.ts`).
