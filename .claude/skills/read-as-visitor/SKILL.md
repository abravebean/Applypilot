---
name: read-as-visitor
description: Find jobs on ApplyPilot that would mislead a visitor (wrong town, pay, hours, level, kind of work), by reading live job pages whole and comparing what is shown with what each posting says. Use for improvement rounds on job data, "find wrong jobs", or after a change to the rules that read postings.
---

# Read the site as a visitor does

Lists of rows hide what a page says. These checks found most of the mistakes fixed since December 2026. They run in
Actions, because the sandbox reaches neither the live site nor the saved crawl. They only read, and print public postings.

1. Pick a check, and a seed nobody used yet (each seed reads other jobs):
   - `live-searches`: types the searches in `inputs[find]` (separated by ";") on a phone screen, a first visit each, and prints the count, notes, first ten jobs and megabytes (about 15 seconds a search).
   - `live-pages`: opens 40 live job pages on a phone screen and prints each one whole (about 4 minutes).
     Add `-f 'inputs[find]=federal jobs'` to open only jobs a visitor finds with that search.
   - `said-and-shown`: compares about 100,000 jobs as the site shows them with the lines their own text labels
     ("Location:", "Pay:", "Work type:"), and prints where the two differ (about 10 minutes).
   - `title-and-shown`: every live job beside its own title (remote, part-time, nights, pay, a season that is over), with 25
     examples of each kind (about 1 minute). Start here after a crawl. Some kinds are right as they are: see `decisions/388-titles.md`.
   - `one-title`: every live job beside the others of its title; prints pay, kind of work and level that stand out (about
     1 minute, no seed). The first run is explained in `decisions/424-anywhere-means-anywhere.md`.
   - `odd-titles`: titles whose words are mostly seen in another kind of work, oddest first (about 1 minute; the seed is the
     page). Fix with a line in `apps/crawler/src/last-look.ts`, and read every title a line moves. See `decisions/449-odd-titles.md`.
   ```sh
   gh api -X POST repos/abravebean/Applypilot/actions/workflows/reading-report.yml/dispatches \
     -f ref=main -f 'inputs[check]=live-pages' -f 'inputs[seed]=7'
   ```
   With `ref` a thread branch it runs that branch's rules. Not while the branch's pull request is open: it cancels its checks.
2. Find the run and read only its lines that start with `## `:
   ```sh
   gh api "repos/abravebean/Applypilot/actions/workflows/reading-report.yml/runs?event=workflow_dispatch&per_page=1" --jq '.workflow_runs[0]|[.id,.status]|@tsv'
   gh api repos/abravebean/Applypilot/actions/runs/<run>/jobs --jq '.jobs[-1].id'
   gh api repos/abravebean/Applypilot/actions/jobs/<job>/logs | sed -E 's/^[0-9TZ:.-]+ //' | grep '^## '
   ```
3. Read every page as someone who wants that job: is the town where the work is, is the pay for this job, would you be surprised
   when you open the employer's page? Write each surprise down, then the rule that made it.
4. Count before fixing: one odd posting is the employer's own; a rule that is wrong on many is ours. Fix the rule, never the one job.
5. Run the changed rule beside the old one over the saved crawl and read what changed, at least 30 of each kind. Half of a first
   draft's changes can be wrong ("remote" in "this is not a remote position").
6. Add the exact wording to the nearest test (names of employers made up), then use the `ship` skill.

Leave alone: what an employer wrote about itself, a job with two real offices, and anything `CLAUDE.md` or `decisions/` says stays.
