# 452: Filled jobs at the biggest chains

On December 26, 98% of the jobs shown had been read that day. The rest were mostly on 13 Oracle boards that list more
than the 2,000 newest jobs one night reads. A saved job that isn't among those 2,000 may be filled or only older, so it stayed
for ten days (`STALE_DAYS`). About 3,200 were in that state. Of 143 asked about one by one, 80 were closed.

- After a capped read, the crawler asks for each missing job's own record (the same address its text came from) and drops the
  ones that have none. At most 600 a board a night, newest first; the rest wait for the next night.
- An error or a request to slow down closes nothing.
- The date a job was last seen isn't moved when it turns out open: older ones still leave after ten days, as before.
  Keeping them for good would fill the room for job texts.
- **Not used**: dropping every missing job that is newer than the oldest one read. 19 of 89 such jobs were still open.
