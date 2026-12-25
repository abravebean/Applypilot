#!/usr/bin/env bash
# Says "true" when this run of jobs-site.yml should publish its site, "false" when a newer run's site is live already or
# is built, tested and next in line. Runs are numbered in the order they were started, and a later one has all of an
# earlier one's changes and a crawl at least as new. When GitHub or the site can't be asked, the answer is "true".
# Needs GH_TOKEN, LIVE (the site's address) and GitHub's own variables. Its reasons go to stderr.
set -u
live=$(curl -fsSL --max-time 20 "${LIVE%/}/data/stats.json?at=$(date +%s)" 2>/dev/null | jq -r '.run // 0' 2>/dev/null)
if [ "${live:-0}" -gt "$GITHUB_RUN_NUMBER" ] 2>/dev/null; then
  echo "Run $live is live, and newer than this one ($GITHUB_RUN_NUMBER)." >&2
  echo false
  exit 0
fi
newer=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/jobs-site.yml/runs?branch=main&per_page=30" \
  --jq ".workflow_runs[] | select(.run_number > $GITHUB_RUN_NUMBER) | .id" 2>/dev/null) || newer=
for id in $newer; do
  # Built and tested, and its publishing hasn't failed.
  ready=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id/jobs" --jq '
    [.jobs[] | {(.name): (.conclusion // "")}] | add // {}
    | .build == "success" and .test == "success" and ((.publish // "") | IN("", "success"))' 2>/dev/null) || ready=
  if [ "$ready" = true ]; then
    echo "Run $id is newer and ready: it publishes this one's changes too." >&2
    echo false
    exit 0
  fi
done
echo true
