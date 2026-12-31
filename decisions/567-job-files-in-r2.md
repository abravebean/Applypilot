# 567: Job files in Cloudflare R2

Kevin wants many more jobs, and chose R2 on Dec 31, 2026. GitHub Pages takes a site of 1 GB: 549,751 jobs filled 725 of the 730 MB kept
for their files, so any new source would have pushed others out.

- Same address (`/d/abc.gz`), answered by a Worker from R2. Pages, the extension, installed add-ons for Claude and Auto-Apply-Bot need no change.
- Bundles of 36 files: 46,656 files twice a day would be 2.8 million saves a month, over the free million. Bundled it is at most 1,296 a publish, and only changed ones are sent.
- The job files go up before the pages, and the live site stays as it is when that fails. On since Dec 31, 2026 (`JOB_FILES_HOME` in `jobs-site.yml`, DEPLOY.md).
- Looked at: Cloudflare's static hosting (free, but 20,000 files a site) and moving the whole site (more to break, nothing more to gain).
- Kevin: it must never charge. Our own limits stop at half of what is free (5 GB, 500,000 saves a month). Reads go only through the Worker, whose free plan stops at 100,000 a day: 6.2 million reads a month at most, of 10 million free. Past that a job opened that day shows without its text.
