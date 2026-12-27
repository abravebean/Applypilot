# 361: jobs on a job system that is offline leave the lists

On December 24, 2026 Gem took itself offline after a security incident (status.gem.com). The crawl only saw "503, try
again tomorrow", so its 1,407 listed jobs stayed, each with an Apply button that opened an error page.

- `apps/crawler/src/systems.ts` runs before each site build and asks up to four boards of each shared job system. A system
  is down only when all four answer with a 5xx. A 429, 403 or 404, or a failure of our own network, says nothing.
- Its jobs leave every list, count and page. Their packs stay, marked `down`, because the private bot and a saved link take a
  missing job as closed. The job page and My jobs say the application site is offline.
- iSolved counts as shared since December 27, 2026: each of its 8,811 employers has an address of its own, and all of them
  answered "503, Unexpected Downtime" at once. A robots.txt that answers with a 5xx counts as that answer; the board itself
  is then not asked for.
- Nothing is saved between builds: they come back with the first build after the system answers. After 10 days without a
  read they leave for good, as any job does.
