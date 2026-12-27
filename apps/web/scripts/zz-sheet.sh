set -e
command -v convert >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq --no-install-recommends imagemagick >/dev/null)
time node --max-old-space-size=6144 apps/web/scripts/fetch-logos.ts --state .crawl-state --minutes 4
ls .crawl-state/logos | wc -l; du -sh --apparent-size .crawl-state/logos
find .crawl-state/logos -name '*.webp' -mmin -4 -printf '%f\n' | sort -R | head -200 > /tmp/n
cd .crawl-state/logos; wc -l /tmp/n
split -l 20 /tmp/n /tmp/row-
for r in /tmp/row-??; do convert $(cat $r) -background '#ccd' -gravity center -extent 70x70 +append $r.png; done
convert /tmp/row-*.png -append -quality 60 /tmp/sheet.jpg
echo SHEETSTART; base64 -w 200 /tmp/sheet.jpg; echo SHEETEND
