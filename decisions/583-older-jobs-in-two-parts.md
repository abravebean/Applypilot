# Phones get the older jobs in two parts

The first search on a phone downloaded about 16 MB (Dec 31, 2026): `list-older.js` alone was 14.6 MB for 401,166 jobs, 71 MB
once unpacked. Of all jobs, 157,000 were posted in the last three weeks, and those rows are about 5.5 MB.

- **`list-weeks.js`** holds the older jobs of the last three weeks, **`list-months.js`** the rest. `list-older.js` stays as it
  was: computers and installed copies of the add-on for Claude read it.
- **A phone or data-saving computer gets the weeks at the first search**, and the months when fewer than 20 jobs are found, at
  "Add older ones", when a search is saved, or for a 30-day or worldwide filter. The count says "from the last 3 weeks" meanwhile.
- **Not split by state or kind of work**, which would be smaller still: asking for one state's file would tell the host where
  the person is looking.
