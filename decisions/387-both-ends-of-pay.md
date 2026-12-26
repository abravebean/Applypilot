# 387: both ends of a pay range, and names people know

- **A lone number was checked against the text beside it**, on all 380,000 jobs: 46,826 show one number, 8,525 of those have another amount within 60 letters. Most are right as they are (a raise after a year, a second shift, hours). The rest were ranges written in ways the reader did not know; `packages/core/tests/pay-both-ends.test.ts` holds one line of each.
- **What stays one number**: a base and its on-target earnings, pay after a year, weekday and weekend rates, two licenses. Two amounts joined by "and" are a range only after "between", "ranges from" or "range is".
- **"Minimum Salary: 18.29 Maximum Salary: 22.99" is by the hour.** Cents on both ends, and nobody is paid $18 a year.
- **An employer is named as its own postings name it** when they never use the board's name and one name fills them (`NAMED_BY_TEXT`). A franchise keeps both: "Walk-On's - 225 Hospitality".
- **A two-letter country on an employer's own site is written out** ("DE" is Germany there, never Delaware).
- **"Similar jobs pay" says nothing** for a "Commercial Driver" whose title asks for no truck license, or for a title that is only a department ("Sales").
