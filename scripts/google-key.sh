#!/usr/bin/env bash
# Run once in Google Cloud Shell (DEPLOY.md, "Telling Google about new jobs"): makes a project with the Indexing API on and a
# service account that can use nothing else, then shows its email address and key. Free, and no billing account is needed.
# Running it again uses the same project and makes another key.
set -euo pipefail
main() {
  account=$(gcloud config get-value account 2>/dev/null)
  [ -n "$account" ] || { echo "Sign in first: gcloud auth login"; exit 1; }
  project=$(gcloud projects list --filter='name=ApplyPilot-Jobs AND lifecycleState=ACTIVE' --format='value(projectId)' --limit=1)
  if [ -z "$project" ]; then
    # Google refuses an id with "google" in it.
    project="applypilot-jobs-$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')"
    gcloud projects create "$project" --name=ApplyPilot-Jobs
  fi
  gcloud services enable indexing.googleapis.com iam.googleapis.com --project "$project"
  email="job-pages@$project.iam.gserviceaccount.com"
  gcloud iam service-accounts describe "$email" --project "$project" >/dev/null 2>&1 ||
    gcloud iam service-accounts create job-pages --display-name='ApplyPilot job pages' --project "$project"
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  # A new account can take a few seconds to be found.
  for i in 1 2 3 4 5 6; do
    gcloud iam service-accounts keys create "$dir/key.json" --iam-account "$email" --project "$project" && break
    [ "$i" -lt 6 ] || exit 1
    sleep 5
  done
  printf '\n\n1. Email address, to add as Owner in Search Console:\n\n%s\n\n' "$email"
  printf '2. Key, for the GitHub secret GOOGLE_INDEXING_KEY. Copy all of it, from { to }. Share it with nobody.\n\n'
  cat "$dir/key.json"
  echo
}
main
