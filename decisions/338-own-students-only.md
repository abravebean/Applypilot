# A school's jobs for its own students leave the list

"WS - Library Assistant", "Dining Student Worker" and "Student - Catering Worker" at a college are for people already studying
there. `ownStudentsOnly` (`apps/crawler/src/open.ts`) reads the title and the school's name, and a text that says "must be enrolled
at" that school. Kept: staff who run the program ("Student Employment Coordinator"), offices with "student" in their name
("Student Accounts Clerk"), aides for one pupil, companies that hire any student, and internships.

`levelOf` files managers of work under mid level, or senior when the title says so: business development, partnerships, events,
contracts, communications, sourcing, proposals, households. Managers of shops, teams, plants and departments stay "Lead / manager".
A closing day counts when the posting says to submit an application by it, and not when it is for a sign-on bonus, a preference, a
start date or an encouragement (`DEADLINE`, `SOFT` in `open.ts`).

"Mid-Level" in a title stays mid level however many years are asked for.
