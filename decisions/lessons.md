# Older lessons

Lessons that no longer fit in [CLAUDE.md](../CLAUDE.md). Search here before working in an area:
`grep -n -i "<area or word>" decisions/lessons.md`. One line each: what caused it, then the rule, then the pull request.

- Two changes made at the same time both edited one long file and conflicted. New notes get a file of their own. (#312)
- An older run published over a newer one. Only the newest run may publish. (#312)
- 1,000 jobs hid the years they ask for: the reader wanted the word "experience". Let the heading above a line say what it means, and compare old and new on every job of the crawl. (#323)
- One job system was down for a night, and 569 employers were each put off as if their own board were broken. Trouble at a shared server says nothing about one employer. (#326)
- A careers site answered "too fast" with empty pages and status 200, and 1,500 jobs were taken for closed. An empty answer is a failure, never an answer. (#332)
- 300 jobs for people abroad sat in the US list: the text spoke of American clients. A plain line about where people must live beats every hint of a country. (#325)
- A new browser feature broke the whole site on older iPhones. Check it against Safari 15.4 first. (#318)
- The first word that matched a rule decided a job's category, and 1,200 were wrong. Compare each title's words with the other categories' words to find them. (#330)
- A line about what was done to the person was turned into "I promoted". Quote it unless the person is the one acting. (#316)
- The runner read words that were on the page before the click as its result. Compare with the page before. (#324)
- A save the browser turned down was reported as done. Check what `write()` returns before saying so. (#324)
- One bad link or character code stopped a whole read. Guard every decode of outside text, and skip only the bad item. (#324)
- Fifty employers were called "All Jobs" or "default" for weeks. Read the plain list of every value a visitor sees (names, places, titles), most used first. (#331)
- Gem went offline and 1,400 listed jobs kept an Apply button that opened an error page for a day. Look at what a button opens, not only at whether we could read the job. (#361)
- Two tabs each read, changed and saved the same list, and one was lost. Such changes take turns (`oneAtATime`). (#324)
- The page worked fast on a computer and froze a phone for seconds. Anything asked of all 300,000 jobs runs in steps (`breatheIfDue` in `client/jobs.ts`). (#322)
- A company stood as the job title, because every test resume wrapped its points and a real one didn't. Vary what a layout leaves out (wraps, marks, indents), not only what it has. (#348)
- 3,700 jobs were missing "near me" for an unknown town, and 2,000 texts showed "&middot;". Count what a reader can't read, not only what it gets wrong. (#333)
- Two thousand old jobs came up as new, because employers put a new date on them. Check what a board says about a job against what we saw ourselves. (#363)
- Part of a page kept the first resume's answer after it changed (picked, edited, another tab). Always use `renderAnew`. (#324)
- A short word matched inside others ("cell" in "excellent") and filled in a wrong answer. Match whole words, test plain questions. (#324)
- 85 school jobs showed the pay of people who already work there: it was the first range in the text. Read who a number is for, not only that it is one. (#402)
- 1,850 jobs showed half their pay and 270 a workplace their own title denied; reading pages found neither. Compare what is shown with the title and the text, on every job. (#388)
- The runner called two kinds of failed sends sent: refused as spam, and pressed while the form was still saving. Know what a site does around the click. (#376)
