# Jobs that hire only abroad, honest levels, and years that are not an ask

Found by reading 45 everyday searches on the Dec 25 crawl, then comparing old and new answers on every job.

**Hires only abroad.** Staffing firms list "Remote" or "Remote (United States)" and say far down "only available for
candidates based in LATAM" or "Location: 100% Remote, South Africa". Their text speaks of American clients, so the usual
signs of a US job are there. Only a plain sentence or a place line of its own counts (`hiresOnlyAbroad` in
`apps/web/src/live-in.ts`); a preference, a pay note ("for candidates based in Brazil, the range is") and "Europe or the
Eastern time zone" don't. 305 jobs from 116 employers left the US list, two from each employer read by eye. A firm that
calls itself nearshore or offshore staffing is abroad when its job names no place.

**Levels.** "Entry-Level" keeps its word whatever years were read, as before. "Junior" does not when 5 years or more are asked
(13 jobs, all government contractors' own ladders). A grade of III or IV asking for two years or less, or paying under
$45,000 a year, is a pay step and not a senior job (315 jobs). A title that also says "Senior" stays senior.

**Years.** Not an ask for work: the longer amount for people without a degree, years of school, years of holding a driver's
license (a commercial one counts), an owner's own years. 530 jobs changed.

**Remote.** A sentence that settles it ("remote work is not an option", "this is an onsite role based in our Boston office")
beats a general word about remote work elsewhere in the posting.
