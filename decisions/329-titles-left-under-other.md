# Titles left under Other, and jobs that aren't jobs

10,300 US jobs had no category, so no category filter found them. All 8,700 of their titles were read or matched by rule.
`LEFT_OVER` (`classify.ts`) is asked last, after every other list, so it can't move a title that already had a category. It
places 2,800 of them. What stays under Other says nothing about the work: "Team Lead", "Supervisor", "Summer Intern".

Also decided:

- Someone who teaches a health subject at a school or college ("Assistant Professor of Nursing", "Medical Assistant
  Instructor") is education. Doctors with a professor's title and a hospital's own nurse educators stay healthcare.
- "Waymo Driver" is software. Translators are filed together, whatever they translate.
- A post that pays for one interview or survey ("Paid Interview on Porting Workflows") is a study, not a job, and leaves the
  list. Paid work by the hour on AI training stays.
- "SF, CA", "OKC, OK", "TX - Austin, TX" and TV stations ("KUSA KTVD-TV Denver") show the town (`mended`, `home-state.ts`).

Two old expectations changed: a clinical professor of nursing was healthcare while a nursing instructor was already
education, and "Department Leader - Land Development" was Other only because nothing knew the words.

How to try a category rule in seconds: save every listed title once from a reading run, then compare `fieldOf` before and after.
