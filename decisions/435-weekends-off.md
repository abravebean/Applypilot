# 435: "No weekends" gave weekend jobs

40 searches were read the way people type them. Towns, pay and dates were right. But a search that said what someone does
*not* want was read as its opposite: "no weekends" ticked Weekends, "not part time" ticked Part-time.

- `readPlain` (`apps/web/src/plain-search.ts`): "not remote" and "no hybrid" pick the other two. Where no filter leaves a thing out
  ("no nights", "not part time") the words are searched as typed.
- New box "Weekends off" (Job type & shift, `?offers=weekendsoff`), which "no weekends", "Monday to Friday", "M-F" and "weekday
  jobs" now turn on. Read strictly from the posting (core `discovery/weekends-off.ts`): it says Monday to Friday, "no weekends" or
  "weekends off", and never speaks of working a Saturday, Sunday or weekend. A store's or a phone line's hours don't count.
- Tried on 403,627 saved jobs: about 20,000 say it. 150 of those and 60 left out were read. A posting that says nothing is left out.

- It sits in the `offers` column (16), because `flags` has one safe bit left.
