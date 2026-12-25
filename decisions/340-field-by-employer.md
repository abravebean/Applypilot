# A vague title takes the kind of work its employer hires for

"Team Leader", "Supervisor" and "Relief" name no kind of work, so they were listed under none and a filter hid them.
`fieldByEmployer` (`apps/web/src/field-by-text.ts`) gives such a job its employer's own kind when at least five of the
employer's other jobs have one and four in five of them agree.

Measured on the crawl of December 25: 7,338 of 332,700 jobs had no kind, 1,021 get one. Of 110 read by eye about five were
arguable, none absurd. Employers that aren't named, and job sites that post for others, are left out. A title that does name
its work is never changed by this.
