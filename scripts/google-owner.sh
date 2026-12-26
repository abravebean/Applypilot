#!/usr/bin/env bash
# Makes the service account of google-setup.sh an Owner of the site. Search Console can't add a service account ("email not
# found", a fault Google knows of since spring 2026), so the account proves it itself, through Google's Site Verification API.
# Run in Google Cloud Shell, twice: the first time it prints a file for apps/web/static; once that file is live, it
# verifies. The file has to stay: Google looks for it again now and then. Prints nothing secret.
set -euo pipefail
site=https://applypilot.kevinvtran.dev/
api=https://www.googleapis.com/siteVerification/v1
main() {
  project=$(gcloud projects list --filter='name=ApplyPilot-Jobs AND lifecycleState=ACTIVE' --format='value(projectId)' --limit=1)
  email="job-pages@$project.iam.gserviceaccount.com"
  me="user:$(gcloud config get-value account 2>/dev/null)"
  gcloud services enable siteverification.googleapis.com iamcredentials.googleapis.com --project "$project"
  role=(--project "$project" --role=roles/iam.serviceAccountTokenCreator --member="$me")
  # For these few minutes only, to act as the account.
  gcloud iam service-accounts add-iam-policy-binding "$email" "${role[@]}" >/dev/null 2>&1
  trap 'gcloud iam service-accounts remove-iam-policy-binding "$email" "${role[@]}" >/dev/null 2>&1' EXIT
  token=
  for _ in $(seq 1 18); do
    token=$(gcloud auth print-access-token --impersonate-service-account="$email" --scopes=https://www.googleapis.com/auth/siteverification 2>/dev/null) && break
    sleep 10 # a new permission can take two minutes to count
  done
  [ -n "$token" ] || { echo "Could not act as $email yet: run this again."; exit 1; }
  ask() { curl -sS -X POST "$api/$1" -H "Authorization: Bearer $token" -H "X-Goog-User-Project: $project" -H 'Content-Type: application/json' -d "$2"; }
  file=$(ask token "{\"verificationMethod\":\"FILE\",\"site\":{\"type\":\"SITE\",\"identifier\":\"$site\"}}" | tee /tmp/owner-answer | jq -r '.token // empty')
  [ -n "$file" ] || { jq -r '.error.message // "no answer"' /tmp/owner-answer; exit 1; }
  printf '\nFILE: %s\n' "$file"
  if curl -fsSL "$site$file" 2>/dev/null | grep -qF "google-site-verification: $file"; then
    ask 'webResource?verificationMethod=FILE' "{\"site\":{\"type\":\"SITE\",\"identifier\":\"$site\"}}" | jq -r 'if .id then "VERIFIED. Owners: \(.owners | join(", "))" else "NOT VERIFIED: \(.error.message)" end'
  else
    echo "NOT LIVE YET: apps/web/static/$file with the text \"google-site-verification: $file\""
  fi
}
main
