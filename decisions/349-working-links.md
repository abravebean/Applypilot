# Apply links that open nothing lead to the form that works

1,200 job links were opened on Dec 25, 2026, one per employer. Nearly all showed the job. Two kinds were dead for every job of
an employer at once:

- **Ashby**, when the employer shows its jobs only inside its own site: `jobs.ashbyhq.com/<employer>/<job>` answers 404 (about 1
  employer in 75; Saronic with 177 jobs, Form Energy with 62). The same address with `?embed=js`, which the employer's site shows
  in a frame, is there and has the form.
- **Greenhouse**, when the employer had links point at its own site and that page is gone (6 of 500 employers).
  `job-boards.greenhouse.io/embed/job_app?for=<employer>&token=<job>` always has the posting and its form.

So the crawl opens one job per Ashby employer, and per Greenhouse employer with links to its own site, about once a week
(`apps/crawler/src/links.ts`, saved in `links.json`), at one page a second per host and only where robots.txt allows it. A board
counts as dead only when the job is not found (404 or 410) and the other page is there; a robot check (403) or a busy server says
nothing, and what was known stays. The build swaps the address (`withWorkingLink`), so the job page, the packs and Fill all get
one that opens. The saved crawl keeps the board's own address.

In a real browser, 100 of 119 employers' own Greenhouse pages showed the whole posting, 12 a list of jobs without it, and 7 a
robot check or nothing. No program can tell those apart safely, so Apply still leads to the employer's page, and the job page adds
"Don't see the job on their page? Open the form directly" (`form` in the job's file).
