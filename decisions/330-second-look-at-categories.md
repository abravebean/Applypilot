# A second look at a job's category

The category rules run in order and the first match wins, so a word early in the list decides alone: "Healthcare Account
Executive" was healthcare, "Heavy Equipment Mechanic 1st Shift PTO & Benefits" was people work, "IT Infrastructure Manager -
Network, Server" was hospitality.

`SECOND_LOOK` (`classify.ts`) is keyed by the category the first pass gave and lists what else in the title overrules it. It
moved 1,247 of 332,788 listed jobs, and each title that moved was read.

How the wrong ones were found, and how to find more: count, for every word and pair of words in the listed titles, which
categories use it. Then list the titles whose words belong mostly to another category than their own. The top 1,500 of
that list were about half real mistakes; past the first 5,000 it is mostly noise.

Levels:

- "Entry Level" in a title wins over a grade beside it. Penske calls its beginner job "Diesel Technician/Mechanic III - Entry
  Level". A title that also says "Senior level" keeps senior.
- A number after "Tower", "Med Surg", "PreK", "PO Box", "Bld" or "Day" is a place or a date, not a grade.
