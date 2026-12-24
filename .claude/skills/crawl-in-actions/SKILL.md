---
name: crawl-in-actions
description: Run or debug the ApplyPilot crawl through GitHub Actions (the sandbox cannot reach job boards). Use for crawler changes, coverage questions, or a failed nightly run.
---

# Crawl through Actions

The sandbox can't reach job boards or github.io, so crawling only happens in the `Crawl` workflow
(`.github/workflows/crawl.yml`), which then starts `Jobs site` (`jobs-site.yml`) to build and publish. Never route around a board's block (Workday 429, SmartRecruiters robots).

1. Test locally first: `node scripts/check.ts crawler` (web is checked too, as a dependent).
2. Start a run (inputs are strings):
   ```sh
   gh api -X POST repos/abravebean/Applypilot/actions/workflows/crawl.yml/dispatches \
     -f ref=main -f 'inputs[budget]=30' -f 'inputs[only]=lever'
   ```
   `only` = greenhouse | lever | ashby | workable | workday, empty for all. `force=true`, an input of `jobs-site.yml`, publishes despite a >30%
   job drop: only with Kevin's say-so.
3. Find it and wait (about every 60s):
   `gh api "repos/abravebean/Applypilot/actions/workflows/crawl.yml/runs?per_page=1" --jq '.workflow_runs[0]|[.id,.status,.conclusion]|@tsv'`
4. Read numbers, not whole logs:
   ```sh
   gh api repos/abravebean/Applypilot/actions/runs/<run>/jobs --jq '.jobs[]|[.id,.name,.conclusion]|@tsv'
   gh api repos/abravebean/Applypilot/actions/jobs/<job>/logs | grep -E "boards|jobs|robots|429|refuse|drop" | tail -40
   ```
   The `Jobs site` run's summary carries `stats.json`. Field/level mistakes are fixed in `apps/crawler/src/classify.ts`
   (core role first, then full title); a push to main rebuilds the site from cached state without a new crawl.
