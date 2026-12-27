set -e
command -v convert >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq --no-install-recommends imagemagick >/dev/null)
time node --max-old-space-size=6144 apps/web/scripts/fetch-logos.ts --state .crawl-state --minutes 4
ls .crawl-state/logos | wc -l; du -sh --apparent-size .crawl-state/logos
find .crawl-state/logos -name '*.webp' -mmin -3.5 -printf '%f\n' | sort -R | head -160 > /tmp/n
cd .crawl-state/logos; montage $(cat /tmp/n) -geometry 48x48+3+3 -tile 20x -background '#ccd' -quality 60 /tmp/sheet.jpg
echo SHEETSTART; base64 -w 200 /tmp/sheet.jpg; echo SHEETEND
