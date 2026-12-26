# 374: remote jobs that don't hire in some states

Found on a live page: "Remote", with "The following states are excluded: AK, CA, CO …" far down in the text.

- `closedTo` (live-in.ts) reads the states a posting names as closed. The job then stands open to all the others, the way "you must live in Ohio" already
  worked, so the filter "Remote jobs open to", the match and the search engine data needed nothing new.
- One to three closed states show by name ("Remote, not in California"), more show as a count ("Remote in 42 states only").
- Only for jobs whose board names no state: "Austin, TX" and "Remote" with a line about California stays a job in Texas.
- A closed town ("San Francisco, CA", "New York metro") closes no state. Neither does what a person isn't ("you aren't based in Texas"), licenses, pay or sales areas.
- "Not in California" in a place is never read as California (`NOT_THERE` in core places.ts), and a search for "california" doesn't find it.
- Left unread: "Applicants residing in California … are not eligible", where the states come first.
