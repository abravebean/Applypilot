# 445: Jobs that don't fit their employer

A new way to find wrong labels: for every employer with 40 or more jobs, list the kinds of work it hardly ever hires for. A
"Pile Driving Crew Member" under hospitality, or a banker under healthcare, stands out at once. About 1,500 titles were read.

- About 300 jobs move by the words in their title (`LAST_LOOK`): "Healthcare Business Banking" to finance, "Milk Hauler" to trades,
  industrial hygienists to science, applied and AI scientists to data (those in life sciences stay in science).
- About 215 move by their employer (`fieldByEmployer` in `apps/web/src/field-by-text.ts`). "Shift Supervisor", "House Manager", "Crew
  Member" and the like stand under hospitality until 7 in 10 of the employer's other jobs are of another kind: a guard company's
  is security, a group home's is healthcare. A bank's branch managers are finance, and the general and district managers of gyms and
  restaurant chains are hospitality.
- Sales and support never win this way: a car wash and a phone shop fill those with everyone.
- Every title that moved was read, old against new.
