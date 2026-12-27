# 481: "More … jobs near …" is counted at build time

**Decided:** the build works out, for each US job, which search to offer under it (`apps/web/src/more-like.ts`) and puts it in the
job's pack as `more`. No `more` means the job's own title around its town, as before.

**Why:** the link always asked for the job's own title. Of 1,204 random live jobs, 542 led to a list with nothing in it but the job; with this rule none did.
The page can't count for itself: the list is 380,000 jobs, and a job page doesn't load it.

**How it picks:** the title, when at least 2 other employers near list it; else the usual name inside the title, one that 5 or more
employers use for mostly the same kind of work; else the kind of work. Beside those, the title in the whole state. One employer's
copies in many shops don't count as other jobs.

**Left alone:** words like "Associate" or "Specialist" are never a search of their own, and a title ending in who someone is
("Registered Nurse Recruiter") is never cut to what stands before it.
