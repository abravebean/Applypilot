# 498: Company logos on every list

Kevin (Dec 26 2026): "how come i dont see the company profile pictures as well". Lists ranked by a resume showed only
initials, because asking for one logo at a time would tell the host which jobs matched (decision 48). That still holds.

- Those lists, the best five, swiping and a typed company name take logos from `data/logos.js`: all of them, 48 px, in one
  file that is the same for everybody. It loads only where it is needed, and not with data saving on or on a slow line.
- A job's page and the companies list ask for the one logo: their own address already says which job or list it is.
- The small copies are made in the crawl (`fetch-logos.ts`) and kept beside the saved logos.
