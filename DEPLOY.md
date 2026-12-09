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
4. **Run it**: *Actions → Jobs site → Run workflow*. The first run reads every board, so it takes up to
   about 2½ hours; after that it runs every night by itself at 2:17 a.m. Mountain.
5. The site appears at `https://abravebean.github.io/applypilot/`.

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

## What runs each night

1. Tests for the crawler and the site (a failure stops the run; yesterday's site stays up).
2. On Mondays, refresh the company list from the public job lists named in `apps/crawler/src/seeds.ts`.
3. Read boards, oldest first, for up to 150 minutes. Boards not reached are read the next night;
   their jobs stay listed for up to 10 days, and boards that keep failing are retried less often.
4. Build the site. If fewer than 100 jobs come out, nothing is published and yesterday's site stays up.
5. Publish. The run summary shows boards read, jobs found, new jobs and failures.

## Limits to know about

- GitHub Pages: 1 GB site, about 100 GB of traffic a month, which covers tens of thousands of visitors.
  Each job is one small file, so the site holds roughly 60,000–100,000 files; that's fine on Pages.
- If Actions stops for 7 days, the cache expires; the next run simply starts fresh (first-seen dates reset).
