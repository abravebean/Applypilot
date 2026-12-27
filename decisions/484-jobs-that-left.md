# 484: what is said about a job that left the list

**Decided:** the crawler keeps the title, company, places and kind of work of a job that left its board (`ClosedJob.was`), beside the
key it already kept to notice reposts. The build writes them, with the jobs that passed 60 days, to `data/left/<last two of the id>.gz`
(`apps/web/src/left-jobs.ts`), and `/job/?id=` reads that file when the job itself isn't there. The 404 page sends `/j/<id>/` to it.

**Why:** thousands of jobs close each day, and links to them live on in search engines, messages and saved lists. All they said was
"Job not found", or "has closed" for a saved job that was only over 60 days old and still open.

**Limits:** 14 days (about 6,000 a day, under 10 MB), US and remote jobs, never the posting's text, and nothing for jobs or companies taken out on request. The answer
for `/j/<id>/` stays a 404, so search engines still drop the page. The job packs keep their shape: other programs read those.
