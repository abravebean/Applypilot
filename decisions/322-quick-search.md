# A search on a phone shows the newest matches and never freezes for seconds

A phone gets the older jobs at its first search. Measured on a made-up list of 305,800 jobs with a 4x slower CPU and 20 Mbps:
the newest matches showed after 0.5 s, then the page froze for 5.6 s while the search text of every job was read at once, and
the full results came after 15.3 s. Now that text is read in small steps (longest freeze 0.8 s, reading the file itself),
work the search doesn't need waits until after its results, and they come after 10.5 s. On a touch device that doesn't save
data the download starts at a tap on the search box, so typing hides part of it. Clearing a search took 3.9 s, now 0.1 s.

Results are the same as before: 310 searches and orders compared gave the same jobs in the same order. A web worker was left
out: every filter, count and row reads the jobs directly, so all of
that would have to move or be copied between threads. Not measured.
