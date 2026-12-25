# 368: years a posting only wishes for, and the role behind a title

Found by reading 40 live job pages on a phone screen, then comparing the old and new rules on half of all postings
(172,611, December 25).

- `WISHED_LATER` (core normalize.ts): "Two years of experience in a management role within a restaurant or retail
  environment preferred" asks for none. The rule looked 60 letters ahead before. 1,238 of the half changed; 60 were read
  and 59 were right, and the one mistake (a wish in brackets about something else) is now a test.
- `experienceIsAPlus`: "previous experience is a plus but not required" counts as "No experience required" only in work
  learned on the job (food, trades, support, care, office) and never for a licensed title. One named skill or brand
  ("Nissan experience is a plus") says nothing about the whole job.
- `saysEntryLevel`: a posting that says "this is an entry-level position" is entry level when it asks for at most two years.
- `withoutHours` (web shared.ts): hours, shifts, "part time", "PRN", years and "1099" at either end of a title are no part of
  the role. It is used for the "More … jobs" link, role pages, the role filter and similar pay.
- "Residential Technician" is healthcare when the posting is about residents in treatment, trades when it is about garage doors.
