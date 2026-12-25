# What reading 80 everyday searches showed

Eighty searches a visitor would type ("night shift warehouse", "nanny", "chemist") ran on the saved crawl, and about 900 rows
were read: the first seven of each and five from further down. Nearly all fit. What did not is fixed by rule.

- **Categories.** "Engineering Manager" was always software, also at a foundry. When a title filed under software does not
  itself speak of code, and its text names four kinds of machine or building work and at most one of software, it is
  engineering (`field-by-text.ts`). CNC programmers are trades, "Business Developer" is sales, nannies are education.
- **Levels.** A capital "I" drawn as a line ("Surgeon I Jacksonville, FL I Flexible Schedule") made people beginners. Two of them
  in one title are lines; one alone is still a grade. "Jr/Sr" at the end of a title is a school.
- **Out.** "Electrical Engineer - Former Intern" and "Returning to … Works" are open only to people who were there.
- **Pay.** A title that says "per visit" beats a board whose only pay field is by the hour.
- **Titles.** "(2 positions)" and "Multiple Positions Open" are taken off the end, and words said twice in a row once.

Checked and right, so left alone: pay above $500,000 (surgeons, sales with commission, AI research), pay under $9 an hour
(tipped work and students), pay above $90 an hour, and "remote" field technicians who start from home.
