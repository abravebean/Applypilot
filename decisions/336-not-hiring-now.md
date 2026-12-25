# Posts nobody is being hired from

A posting that says further down "this is a future opportunity", "no hires will be made against this req" or "we are not
currently hiring for this position" costs a person an application and an answer. All 468,000 saved postings were read by rule,
and every one that leaves (about 290, from 115 employers) was read by eye.

- **Leaves**: the post says that there is no opening now, or that it only fills a list (`NOT_NOW`, `ON_A_LIST` in `open.ts`); a
  title that ends in a mark for later, "Account Manager (Future Opportunities)" (`POOL_MARK`), or that names no job
  ("Opportunistic Application").
- **Stays**: evergreen posts that do hire, "current and future openings", freelance networks that hand out work (linguists,
  contractors), "always accepting applications", and "you may not hear back if we do not have an open role".
- **Remote against the text**: a board says "remote" and the posting says that this job is on-site or in the office: the text
  wins (`onsiteHere` in `classify.ts`), unless the sentence is about hybrid, travel or only some of the people.

A new wording is tried against the whole crawl first: "rather than a single …" and "if we do not have an open role" both took
real jobs at first.
