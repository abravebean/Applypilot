# Putting the jobs site online (free)

Everything runs on GitHub's free tier:

| Piece | Where | Cost |
|---|---|---|
| Nightly crawler (reads ~4,000 company job boards) | GitHub Actions | Free on a public repository |
| Crawler memory between nights | GitHub Actions cache (private to the repo, never published) | Free |
| The website | GitHub Pages | Free on a public repository |
| Resume matching, saved jobs | Each visitor's own browser | Free, and nothing to store or protect |

There is no server and no database, so there's nothing to pay for and no personal data to hold.

## One-time setup (about 5 minutes)

1. **Create the repository**: on GitHub, choose *New repository* and name it `applypilot`. Make it **Public**:
   Actions minutes and Pages are only unlimited and free on public repositories. The code holds no
   personal data: resumes never reach the repo or the site.
2. **Push this code** to it (`git push origin main`).
3. **Turn on Pages**: *Settings → Pages → Build and deployment → Source: GitHub Actions*.
4. **Run it**: *Actions → Crawl → Run workflow*. It reads the boards for up to 5 hours, then starts *Jobs site*,
   which builds and publishes; after that it runs by itself about twice a day.
5. The site appears at `https://abravebean.github.io/Applypilot/` (or at your own domain, below).
   It lives at **https://applypilot.kevinvtran.dev** since Dec 11 2026.

## Optional settings

*Settings → Secrets and variables → Actions → Variables*:

- `CONTACT_EMAIL`: the address shown for removal requests and questions. Use a dedicated address
  (for example a free `applypilot.jobs@…` mailbox), not a personal one. Until it's set, the site points to
  the repository's GitHub Issues instead.
- `SITE_URL`: set this only after you add your own domain (below), e.g. `https://applypilot.jobs`.

## Your own domain (the only part that costs money, and it's optional)

A domain is about $10–15 a year. Buy it anywhere (Cloudflare Registrar sells at cost), then in
*Settings → Pages → Custom domain* enter it and follow GitHub's DNS instructions. Set the `SITE_URL`
variable to the new address. HTTPS is free and automatic.

How ApplyPilot does it now: `kevinvtran.dev` is on Cloudflare, `applypilot.kevinvtran.dev` is the Pages custom
domain (GitHub redirects the old github.io address to it), and the repo variable `SITE_URL` is
`https://applypilot.kevinvtran.dev`. With `SITE_URL` set, the build uses `/` as its base path and writes the
canonical links, sitemap and `robots.txt` for that address, the crawler's user agent points at its `/bot/`
page, and the live check after each deploy tests that address. Cloudflare also sees each request, which the
privacy page says; if you turn on Cloudflare features that add scripts or cookies (Web Analytics, Rocket
Loader, bot challenges), update the privacy page in the same change, and the live check will fail on any
request to another host.

## Job files in Cloudflare R2

GitHub Pages takes a site of 1 GB, and by Dec 30 2026 the job files alone were 725 MB. With `JOB_FILES_HOME` set to
`r2` at the top of `jobs-site.yml`, that workflow puts them in the R2 bucket `applypilot-jobs`, bundled 36 to a file, and a small
Worker (`apps/web/r2/worker.ts`) answers for them at the address they always had, `/d/*`. Free up to 10 GB, a million saves and ten million reads a month, and
100,000 Worker requests a day. One publish saves at most 1,296 files.
Cloudflare has no spending limit for R2, so `publish.ts` has ours: it refuses at 5 GB held or 500,000 saves in a month. The bucket stays private, and the account
stays on the Workers Free plan, which stops at its daily limit and doesn't bill.

Setup: turn on R2 in Cloudflare, then make a token with *Account › Workers R2 Storage*, *Account › Workers Scripts* and
*Zone › Workers Routes* (kevinvtran.dev), all *Edit*, and save it as the repository secret `CLOUDFLARE_API_TOKEN`.
To go back: empty `JOB_FILES_HOME`, push, and once it is live delete the route `/d/*` in Cloudflare.

## Telling Google about new jobs

After each publish, `apps/web/src/tell-google.ts` tells Google which job pages are new and which are gone, through its free
Indexing API (200 pages a day). There is no key: Google lets in runs of this repository on `main`, because GitHub vouches for
them. The `tell-google` job of each *Jobs site* run says how many pages it sent, or what is missing. How it was set up:

1. In [Google Cloud Shell](https://shell.cloud.google.com/?show=terminal), run `scripts/google-setup.sh`. It makes the project
   "ApplyPilot-Jobs" and prints two settings, which stand in `jobs-site.yml`.
2. Google asks that this account is an Owner of the site. Search Console can't add such accounts ("email not found"), so the job
   proves it itself with `apps/web/static/google….html`: that file has to stay. For a new account, `scripts/google-owner.sh`
   in Cloud Shell prints the file it needs.

## How many people use it

Cloudflare > kevinvtran.dev > Analytics, filter **Path** equals `/count/new.js` (browsers somebody used for the first time) or
`/count/day.js` (one for each browser on each day it is used), for up to the last 30 days: "Total requests" is the number.
Don't quote Cloudflare's own "visits" or "unique visitors": most of them are search engines and our own tests.
A person with a phone and a computer counts twice, and so does someone who clears their browser. `apps/web/src/client/count.ts`.

## What runs each night

`crawl.yml` (steps 1 to 3), then `jobs-site.yml` (4 and 5), which also runs after every push.

1. Tests for the crawler (a failure stops the run; yesterday's site stays up).
2. On Mondays, refresh the company list from the public job lists named in `apps/crawler/src/seeds.ts`; on other nights, only add companies newly committed to `apps/crawler/seeds/companies.json` (no downloads).
3. Read boards, oldest first, for up to 300 minutes. Boards not reached are read by the next crawl;
   their jobs stay listed for up to 10 days, and boards that keep failing are retried less often.
4. Test and build the site. If fewer than 100 jobs come out, nothing is published and yesterday's site stays up.
5. Publish. The run summary shows boards read, jobs found, new jobs and failures.

## Limits to know about

- GitHub Pages: 1 GB site, about 100 GB of traffic a month. A home visit is about 11 MB, so that is only some 9,000 visits
  unless Cloudflare answers them. It keeps copies of `.js`, `.css`, `.gz` and `.bin` files, never `.json`: give any new big
  file one of those endings (`apps/web/src/data-file.ts`). The live check warns when the job list isn't kept.
- Cloudflare's cache rule "Keep ApplyPilot pages (10 minutes)" (kevinvtran.dev > Caching > Cache Rules) keeps the pages too,
  so an update can take 10 minutes to show. In a hurry: Caching > Configuration > Purge Everything.
  Each job is one small file, so the site holds roughly 60,000–100,000 files; that's fine on Pages.
- A second rule, "Keep ApplyPilot versioned files (4 hours)", keeps `/assets/chunk-*` and `/data/*?v=…` for 4 hours, in browsers
  too: their address changes when their content does. Errors (400 and up) are never kept. Smart Tiered Cache (Caching > Tiered
  Cache) is on, so Cloudflare's locations share copies. After changing the shape of a data file, Purge Everything once it is live.
- If Actions stops for 7 days, the cache expires; the next run simply starts fresh (first-seen dates reset).
