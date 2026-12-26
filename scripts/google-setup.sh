#!/usr/bin/env bash
# Run once in Google Cloud Shell (DEPLOY.md, "Telling Google about new jobs"). It makes a project with the Indexing API on and a
# service account, and lets this repository's workflows on main sign in as that account. There is no key to copy, keep or lose:
# GitHub vouches for the run, and Google gives it a pass for an hour. What it prints is not secret. Free, no billing account.
# Running it again changes nothing.
set -euo pipefail
repo_id=1490462610 # abravebean/Applypilot; the number stays when a name changes hands
main() {
  account=$(gcloud config get-value account 2>/dev/null)
  [ -n "$account" ] || { echo "Sign in first: gcloud auth login"; exit 1; }
  project=$(gcloud projects list --filter='name=ApplyPilot-Jobs AND lifecycleState=ACTIVE' --format='value(projectId)' --limit=1)
  if [ -z "$project" ]; then
    # Google refuses an id with "google" in it.
    project="applypilot-jobs-$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')"
    gcloud projects create "$project" --name=ApplyPilot-Jobs
  fi
  gcloud services enable indexing.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project "$project"
  number=$(gcloud projects describe "$project" --format='value(projectNumber)')
  email="job-pages@$project.iam.gserviceaccount.com"
  pool="projects/$number/locations/global/workloadIdentityPools/github"
  gcloud iam service-accounts describe "$email" --project "$project" >/dev/null 2>&1 ||
    gcloud iam service-accounts create job-pages --display-name='ApplyPilot job pages' --project "$project"
  gcloud iam workload-identity-pools describe github --location=global --project "$project" >/dev/null 2>&1 ||
    gcloud iam workload-identity-pools create github --location=global --display-name=GitHub --project "$project"
  gcloud iam workload-identity-pools providers describe applypilot --workload-identity-pool=github --location=global --project "$project" >/dev/null 2>&1 ||
    gcloud iam workload-identity-pools providers create-oidc applypilot --workload-identity-pool=github --location=global --project "$project" \
      --issuer-uri=https://token.actions.githubusercontent.com \
      --attribute-mapping=google.subject=assertion.sub,attribute.repository_id=assertion.repository_id \
      --attribute-condition="assertion.repository_id == '$repo_id' && assertion.ref == 'refs/heads/main'"
  # A new account can take a few seconds to be found.
  for i in 1 2 3 4 5 6; do
    gcloud iam service-accounts add-iam-policy-binding "$email" --project "$project" --role=roles/iam.workloadIdentityUser \
      --member="principalSet://iam.googleapis.com/$pool/attribute.repository_id/$repo_id" >/dev/null && break
    [ "$i" -lt 6 ] || exit 1
    sleep 5
  done
  printf '\nDONE\nGOOGLE_PROVIDER: %s\nGOOGLE_ACCOUNT: %s\n' "$pool/providers/applypilot" "$email"
}
main
