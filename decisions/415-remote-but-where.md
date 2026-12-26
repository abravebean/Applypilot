# 415: remote, but where

Found on Dec 26 2026 by reading 40 live job pages whole (`live-pages`, seed 17), then on all 403,663 US and remote jobs.

- **The top of a remote job's page** said only "Remote", though 11,977 of the 29,417 remote jobs name a town or a state. A sales job for Atlanta looked
  like one for anyone. It now says "Remote · Atlanta, GA", as the list already did. "United States" and "Remote (…)" add nothing, so they stay out.
- **People abroad** (`ONE_FROM` in `apps/web/src/live-in.ts`): "We are looking for an account manager based in South Africa", on a board that says "Remote".
  Nine jobs leave the US list. "Based in Montreal, Toronto, Denver or Miami" takes people here too and stays; the count over all jobs showed that one.
- **Places**: "NY, US, CA, IL, US" is three states, "Southern, California" is Southern California (`inFull` in `place-words.ts`).
- **The check of the live site** failed once, minutes after an update: it read a brand-new job from a file Cloudflare had kept. A visitor's page asks again
  in that case (`readPack`), so nobody saw it. The check now goes on to the next job.
- The build's last line also says how many companies have US or remote jobs, the number the launch posts quote.
