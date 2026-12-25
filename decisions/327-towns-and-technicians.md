# Jobs whose town we didn't know, and what a technician works on

Found by listing every US job that isn't remote and has no town on our map: 13,500 of 296,000. About 9,000 of them name only
a state. The rest named a real place we didn't know, so a search "within 25 miles" passed them by.

**Places that are no town of their own** are in `apps/web/data/more-places.json`: townships, bases, counties, neighborhoods and
regions, each with the known town it is in or beside. `scripts/us-cities.cjs` adds them to `us-cities.json` at that town's
spot, and a test checks that the two files agree. A county is put at its main town, so its distance is only roughly right.

**Longer names.** "South Austin", "Columbia South", "Moon Twp", "Boston Hub" and "Lubbock #5 (2602 50th St.)" count as the town
in them (`townWithin` in `place.ts`), but only when the whole name is no town: South Bend stays South Bend. The posting's own
words stay on the page. Townships whose name many share in one state ("Washington Township, NJ") stay unknown.

**Misspellings.** One letter wrong, missing, extra or swapped, with exactly one town of that state a letter away, is that town
(`respelled`). A name that is a town in another state ("Boston, CT", "Clifton, ME") may be a real small place or the wrong
state, so it is left alone. The page shows the right spelling.

**The board's own town stays.** When a title or text only names the county or region around the listed town ("Polk County" for
Lakeland), the town the board gives leads (`asPosted`). Neighborhoods of New York City count as New York.

**Technicians.** "Technician" alone says nothing about the work, and boards file it under Engineering. What stands before it
decides (`TECHNICIANS` in `classify.ts`), and only when nothing else in the title or the board's department gave a category.
