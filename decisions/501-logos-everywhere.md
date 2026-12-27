# 501: Company logos on every list

Kevin (Dec 26 2026): "how come i dont see the company profile pictures as well". Lists ranked by a resume showed only
initials, because asking for one logo at a time would tell the host which jobs matched (decision 48). That still holds.

- Those lists, the best five, swiping and a typed company name take logos from `data/logos.js`: the companies with the
  most jobs, up to 4 MB, in one file that is the same for everybody. It loads only where it is needed, and not with data
  saving on or on a slow line.
- A job's page and the companies list ask for the one logo: their own address already says which job or list it is.
- Only Greenhouse, Lever and Ashby companies had logos, 4,000 of 30,000. The probe (`logo-probe.ts`, check "logos" of the
  Reading report) showed where Paylocity, BambooHR, Hireology, Recruitee, Teamtailor, Personio, Breezy, JazzHR, Oracle
  and employers' own sites keep them. robots.txt is asked first; Gem says no.
- Kept as 64 px WebP on white, about 1 KB each, since the site is near GitHub's 1 GB. A logo that can't be seen on white is
  left out.
