# Updates build side by side, and only publishing takes turns

Dec 25 2026. Kevin: improve the important parts. On a busy evening a merged change took 17 to 21 minutes to go live and
waited behind the run before it; at 03:45 UTC seven were in line. Once Cloudflare kept pages for 10 minutes, the live
check at the end of each run held the line longer still. Measured on real runs: tests 3 minutes, building 10 to 15,
uploading and publishing 2.

- **Runs no longer wait for each other** (`jobs-site.yml`). Testing and building are two jobs at the same time. Only
  `publish` takes turns, about a minute each, and it needs both. `scripts/publish-turn.sh` stops an older run from
  publishing over a newer one. The live check is its own job after that, and leaves when a newer version is live.
- **Each posting is read again only when it changed** (`read-before.ts`). The build keeps what it read from every
  posting, with a hash of the posting, under a hash of the code that reads them. Reading 405,676 postings took 322
  seconds, and 10 when they were read before. A changed rule reads everything again.
- **The companies' own words are read on all processors** (`own-words.ts`), and a job's places are worked out once. The
  build's log says how long each part took.
- Compared on the saved crawl (404,564 jobs): every data file, job file and page is the same as from the old build.
- **Decisions are files** in this folder: two rows added at the end of one table always conflicted. `DECISIONS.md`,
  `CHANGELOG.md` and `whats-new.ts` merge by keeping both sides (`.gitattributes`; git does it, GitHub's button may not).

Not done: splitting one build over several machines. It would only help a build that reads everything again.
