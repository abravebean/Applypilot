# An empty page means slow down

After the first full read of the nine employers' own careers sites (#293), Sport Clips had 1,974 of the 3,480 jobs in its
sitemap. All 50 missing pages sampled read fine later. Reading 240 of them at one a second gave 146 jobs and 94 empty
pages with status 200, in bursts: its server answers about 36 pages a minute and sends nothing for the rest.

So Sport Clips is read at one page every two seconds (`everyMs` in `employer-sites.ts`), and an empty page counts as a
failed one on every site: the job keeps what is known of it, and three in a row leave the rest for the next run. Before,
an empty page on the two-weekly second look would have closed a job that was still open.
