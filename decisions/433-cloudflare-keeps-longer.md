# 433: Cloudflare keeps the job list and code for 4 hours

Measured on the live site on Dec 26 2026, with the 10-minute rule of decision 300 on. A kept file answered in about 20 ms. One
that had run out, or was new to a location, took 60 to 180 ms, and `list-older.js` 1.2 to 1.5 s. With few visitors spread
over many locations, many visits meet a file that has run out.

With Kevin's yes, two free settings in the Cloudflare account:

- **Smart Tiered Cache**: a location without a copy asks another Cloudflare location before GitHub.
- **A rule for files whose address changes with their content** (`/assets/chunk-*`, and `/data/*` with `?v=`): 4 hours, in browsers too.
  So a person who comes back the same day doesn't download the 13.6 MB list again unless it changed.

Pages, `style.css` and the pages' own scripts stay at 10 minutes. In the seconds after an update GitHub can still answer with an old file
at a new address: an old list for some hours does little harm, an old script beside a new page can break it. That is also why it is
4 hours and not a year. Errors aren't kept: a missing file was checked and answers 404 with no time to keep it.
