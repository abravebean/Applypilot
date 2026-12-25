# Updates build side by side, and only publishing takes turns

Dec 25 2026. Kevin: improve the important parts. On a busy evening a merged change took 17 to 21 minutes to go live and
waited up to 20 more behind the run before it; once Cloudflare kept pages for 10 minutes, the live check at the end of
each run held the line even longer. Measured on real runs: tests 3 minutes, building 10 to 14, uploading and publishing 2.

- **Runs no longer wait for each other** (`jobs-site.yml`). Testing and building are two jobs at the same time. Only
  `publish` takes turns, a minute each, and it needs both. `scripts/publish-turn.sh` stops an older run from publishing
  over a newer one. The live check is its own job after that, and leaves when a newer version is already live.
- **Each posting is read again only when it changed** (`read-before.ts`). The build keeps what it read from every
  posting, with a hash of the posting, under a hash of the code that reads them. A changed rule reads everything again.
- **All processors do the slow parts**: opening the crawl and checking its postings (`read-crawl.ts`), and zipping job
  files. Finding a company's sentence about itself no longer cleans up every whole sentence to look at its first word.
- Compared on the saved crawl (404,564 jobs): every file of the site is the same, byte for byte, as the old build's.
- **Decisions are files** in this folder, since two rows added at the end of one table always conflicted.
  `whats-new.ts` and `DECISIONS.md` merge by keeping both sides (`.gitattributes`; git does it, GitHub's button may not).

Not done: splitting one build over several machines. It would only help a build that reads everything again.
