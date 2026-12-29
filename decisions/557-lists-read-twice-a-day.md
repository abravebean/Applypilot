# Lists that cost one request are read twice a day (Dec 29 2026)

- Two crawls run a day, but a company read by the first was left alone by the second. A job posted at 9 in the morning
  Eastern showed the next morning.
- Greenhouse, Lever and Ashby answer a whole board with one request to an API made for listing jobs. The later crawl
  reads those (12,840 boards on Dec 27) again when the last read is 8 hours old or more (`TWICE_A_DAY`, `readAt`).
- The pace per system stays the same. Crawls now often use all their 300 minutes, but that is the slow systems (iSolved,
  BambooHR): each host is read beside the others, and on Dec 28 and 29 these three were read whole in the same time.
- Systems that need several requests per board, or one page per job, stay at once a day. The bot page says all this.
