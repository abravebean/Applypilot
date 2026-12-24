#!/usr/bin/env bash
# Installs a Playwright browser in CI. The download or apt sometimes hangs for good, and the nightly crawl would wait
# with it. It takes 15 to 40 seconds when it works, so a try that hangs is stopped soon and started over; the last
# tries get longer, for a slow mirror. (Three tries of 5 minutes once held a site build up for 15.)
set -u
for limit in 90 90 150 300; do
  timeout -k 10 "$limit" npx playwright install --with-deps "$1" && exit 0
  echo "::warning::Installing $1 failed or hung (stopped after $limit seconds)."
  sudo pkill -x apt-get || true
  sleep 5
done
exit 1
