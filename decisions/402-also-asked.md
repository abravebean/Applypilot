# 402: what a posting asks for besides work and school

Found on Dec 26 2026 by counting the sentences many live postings share about who can get the job.

- **"Also asked" on a job page** (`apps/web/src/also-asks.ts`): your own car, your own tools, no tobacco or nicotine, sharing the employer's faith.
  Only where the posting makes it a condition. "May be required", "if you drive", "preferred", "tobacco-free workplace" and "read our Statement
  of Faith" say nothing. It is read on the page from the posting's own text, so the list and its filters don't know it.
- **Left out on purpose**: jobs for one sex (about 20, mostly shelters and camps), Native American preference (a preference, not a condition),
  weight limits of ladders and trucks, and "reliable transportation", which can be a bus.
- **Pay for staff**: "The salary range for internal candidates is …" is skipped (`FOR_STAFF` in core `pay.ts`). When nothing else is named, the job
  shows no pay.
- **Contract bids**: a job that waits for a contract stays listed with its note. "Not yet an approved position" is not a job yet, so it goes.
