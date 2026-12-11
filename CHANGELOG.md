# Changelog

What changed for people using ApplyPilot, newest first.

## Unreleased

- **Mission control** (`/lab/`): pick a sample job, a random live job, a job link (Greenhouse, Lever, Ashby or this site) or paste a posting, and watch twelve agents take it from posting to a ready application in your browser in about a tenth of a second: posting reader, skill matcher, deal-breaker scan, interview odds, an evidence matrix that pairs each requirement with the resume line that proves it, a strategy swarm, an exact optimizer that searches every page your own lines can make (with its Pareto front), a held-out check of that page with an honest confidence interval, a critic that asks for proof of any must-have it leaves out, a validator that proves every line is yours, a cover letter, a dry run of the application form that leaves unknown questions to you and never presses Submit, and a final apply / review / skip call. Try it with a fictional person or your own saved resume; download the tailored PDF or the full agent trace. Nothing you type there is stored or sent.
- **On-device AI model in Mission control**: turn it on and a small neural sentence model (all-MiniLM-L6-v2, 23 MB, downloaded once from this site and checked against a fingerprint built into the page) runs in your browser to judge which resume line really proves each requirement, by meaning rather than shared words, and shows the words it matched. When it can't tell, it says "unsure" and leaves that pairing to you instead of guessing. A model card shows how each matcher scores on a labelled test set, with error bars and a calibration plot. It only scores; it never writes a word, and nothing leaves your device.
- Mission control also shows which lines on your page hold up which requirement, how much the chosen page depends on how the screeners are weighed, and a clearer chart of every page it searched.
- Job pages have a "Run in Mission control" button.
