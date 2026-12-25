# "Unpaid" counts only when it is said of the job

A posting read as unpaid never reaches the site. The rule took any "unpaid", so an unpaid lunch, unpaid invoices at a billing
desk, "no fee to agencies" or a Volunteer Coordinator's title hid a paid job. `apps/crawler/src/trust.ts` now asks what the
word is about: the role, the internship, the pay line, a board seat.

Measured on the saved crawl of December 25 (730,088 postings), old and new rule side by side: 1,548 were hidden, 841 with the new one (a few more were freed after),
and none that were shown are hidden. The hidden and freed ones were read by eye. More come back with the next crawl: boards that
send the whole text in their list drop such a posting before it is saved, so those could not be counted.

Commission-only jobs stay hidden, as before.
