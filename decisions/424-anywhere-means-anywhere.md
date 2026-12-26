# 424: anywhere means anywhere, and jobs beside others of their title

Found on Dec 26 2026 by reading 200 live job pages (`live-pages`, seeds 20 to 24) and by comparing all 359,375 live jobs with the others of their title.

- **Remote from anywhere in the US** (`apps/web/src/anywhere.ts`). Some remote jobs showed the head office's town although the posting says
  "work from anywhere in the US". Their page now says "Remote (United States)". The job keeps its place when the posting ties the person to it: licensed work,
  a sales area or a state in the title, a state to live in, or the town named as a place to serve or visit.
- **Starter jobs with a longer name** (`ANYWHERE_STARTER` in `classify.ts`): "Memory Care Caregiver", "Pharmacy Cashier" and "Front of House Team" are entry level like
  "Caregiver" and "Cashier". A word that asks for more ("lead", "experienced", "licensed") still stops it, and so do years in the text.
- **Kinds of work**: shift supervisors in a factory are trades, not restaurants; litigation associates are legal; imaging technologists are healthcare.
- **Pay**: a federal job that lists "34.71-42.63 per year" is by the hour; "$20.71 a Class A CDL" isn't pay for teaching a class.
- **A new check, `one-title`** (Reading report): prints jobs whose pay, kind of work or level stands out among jobs of the same title. The comparison it grew from found wrong pay
  on 3 of 359,375 jobs (fixed above) and a few dozen mixed-up kinds of work.
