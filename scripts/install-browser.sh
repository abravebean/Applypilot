#!/usr/bin/env bash
# Installs a Playwright browser in CI. The download or apt sometimes hangs for good, and the nightly crawl would wait
# with it: each try gets 5 minutes, then starts over.
set -u
for try in 1 2 3; do
  timeout -k 10 300 npx playwright install --with-deps "$1" && exit 0
  echo "::warning::Installing $1 failed or hung (try $try)."
  sudo pkill -x apt-get || true
  sleep 10
done
exit 1
