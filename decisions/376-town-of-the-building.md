# 376. An Oracle job listed under "United States" takes the town of its building

- About 1,460 on-site Oracle jobs were listed only as "United States" and 140 only under a state, so "near me" never found them.
- Oracle's list can also give the building each job is filed under (`workLocation`), in the same request. It is used only when the list names no town, never for a remote job, and never for an office nobody goes to ("At Home, US").
- Asked of 170 employers' lists on Dec 26: 637 of 2,061 such jobs got a town. 200 of them read by eye: all right.
- A town is still never guessed from an employer's other jobs. Employers who file no building keep "United States".
