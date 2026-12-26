# 421: remote, from these states

Found on Dec 26 2026 by reading 120 live job pages found with "remote customer service", "warehouse" and "remote data entry" (`live-pages`, seeds 18 to 20,
with `find`), then counted on every saved job.

- **Remote, but only from some states** (`inAList` in `apps/web/src/live-in.ts`). The reader knew "must reside in" and "hiring in the following states". About
  400 of the 31,500 remote jobs say it another way: "Eligible Hiring States: AL, AZ…", "We can only employ people living in…", "Location: Remote - NY, PA, TX",
  "Remote work must be performed while residing in…". Their pages said "Remote" and no more, so people in other states applied for nothing. It now looks for
  three or more states in a row and reads the words right before and after them. States of pay, licenses, customers, offices, sales areas and wishes don't
  count, nor does a list that is cut short, has a preferred half, or says "or a bordering state".
- **Pay with no dollar sign** (`payInThousands` in core `pay.ts`): "Salary Description 70-85k", "135K-160K base salary", "The range is 275-400k". About 115 US
  jobs. Left out: another currency, pay that hangs on commission ("OTE", "earning potential"), deal sizes, one range for several levels.
- **Talent pools** (`open.ts`): "Accepting applications for future openings", "not an open position", "Employment Pool", and general applications whose text
  begins with the board's own "Job type" line. About 65 leave the list. "Current and future openings" stays: there is a job now.
- Left alone: jobs only for Puerto Rico (about 15, nearly all say so in the title).
