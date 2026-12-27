# 487: the kind of work of a job at a school

**Problem.** The kind of work is read from a title alone. At a school the same words mean something else: "Superintendent" was
filed under construction, "Principal" under office work, "Building Aide" under healthcare, "Lunchroom Supervisor" under support.

**What we do.** `apps/web/src/school-jobs.ts` looks at the employer's name first (`isSchool`: districts, public, charter and
parish schools; not colleges, trade schools or companies that serve schools), then moves the titles it knows. Every other
title keeps the kind of work the other rules gave it. All 20,800 live school jobs were compared old against new: 648 move.

**Left alone.** Superintendents of buildings and grounds stay under trades and those for human resources under people. Health
aides, nurses, therapists and social workers stay under healthcare, secretaries and clerks under office work. Aides who
ride the bus are filed with its drivers.
