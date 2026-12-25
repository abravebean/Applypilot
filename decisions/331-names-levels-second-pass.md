# Real employer names, beginner titles, and a second pass over categories

**Employers.** About 70 boards were named for their page ("All Jobs", "default", "Current Opening", "Join Our Team!"), so
their jobs sat under an employer nobody can look up. Each board's postings were read, and the name they use is in
`NAMED_BY_TEXT`. By rule (`company.ts`), "Open Positions at Start Early" and "TransImpact Open Positions" lose the page's
words. When neither the board, its address nor its postings name anyone, the list says "Employer not named": such a board gets no
company page and no page for search engines, and a letter to it opens "Dear Hiring Team".

**Levels** (`levelOf`). "No experience necessary", "We will train you", "… in Training", "Helper" and "Nurse Resident" mean
a beginner is wanted, so they are entry level. "Paid training" alone is not: a mammography course pays trained
technologists. An extern is an intern. A returnship is for people with years behind them, so it is mid level.
Someone who draws buildings, ships or gardens is an architect from the day they are licensed, so "Project Architect" is mid;
a solutions or software architect stays senior. "Senior Care Assistant" looks after seniors.

**Categories.** 380 more titles moved with the word comparison of decision 330, each one read.

**Titles.** "(Req 1325)", "[Job - 33038]", "Job Code 83517074" are the employer's own numbers and are taken out.
