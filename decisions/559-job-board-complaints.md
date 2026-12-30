# 559: What people hate about job boards

Kevin (Dec 30 2026) asked for the most common complaints about job boards, and to fix and advertise them. Best source found:
iHire's survey of 1,054 US job seekers (July and August 2026), from a job site's own members, so a hint and not proof.
Of the complaints it counts, most were already met (free, no emails, scam checks, short forms). What was missing:

- No pay listed (61% won't apply): the lowest pay to pick was $40k, which also hid lower paid jobs. `pay=1` (`PAY_LISTED`)
  now means any pay the posting states.
- The same jobs again: "Hide jobs I applied to", kept between visits, off at first so nothing vanishes unasked.
- Ghost jobs: a job's page says when it was put up again two or more times. Only a count, never called fake (decision 170),
  and not on Paylocity, Oracle and iSolved, where an old job can look taken down (BUG-23).

`/job-board-complaints/` lists them with what we do, and says what we can't fix: companies that never reply.
