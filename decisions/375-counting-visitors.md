# 375: how many people use ApplyPilot

Kevin wants a true number of users to show others. Cloudflare's own totals can't be it: on Dec 25 2026 it showed 15,000 "visits"
in a day, and its busiest addresses were a search engine's robots and our own test machines.

- A browser asks our own site for `count/new.js` once ever and `count/day.js` once a day; Cloudflare counts the requests. Robots
  that say they are robots, and browsers run by tests, don't ask.
- Not Cloudflare Web Analytics: it needs an outside script, which the site promises not to load, and counts visits, not people.
- What it counts is browsers, so say "visitors" and never "sign-ups" or "accounts". Someone with two devices counts twice.
- Whoever opens a resume, a search or a job is not told apart: the count knows only new or not, and which day.
