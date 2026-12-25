# Years of experience and "remote" read from the posting's own lines

**Years.** A line of the requirements that starts with an amount ("3+ years directly supervising teams"), gives it as a
minimum ("(minimum 2 years)") or sets it by degree ("BS + 7 years") asks for that many years even without the word
"experience" (`YEARS_LISTED` in core `normalize.ts`). Only under a heading for requirements: elsewhere such a line is as
often the company's age, a bonus or a clean driving record. Old and new were compared on every job of the Dec 25 crawl:
1,000 jobs that showed no years now do, 163 changed, and about 330 of these were read by eye. Oracle's "Years: 6 to 10+
years" counts too.

**Remote.** A job its board calls on-site is remote when its text has "Location: Remote" on a line, or when its only
place is "United States" and the company calls itself remote-first (`remoteByText` in `classify.ts`). A remote-first
company's job that names a town stays on-site: those words are about the company. "Remote or hybrid", "Remote sites"
and work done with the hands stay as the board says. 336 jobs changed, nearly all read by eye.

**Titles.** A year at a title's start or end that is this year or past is dropped (`withoutPastYear`), except beside words
that give it a meaning (season, graduates, class, a product's name).
