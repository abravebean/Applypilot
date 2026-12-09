# Form filler (to be merged)

The form filler comes from Kevin's separate patch (built and tested against live Greenhouse and Lever forms). It is
merged here as-is, not rewritten.

How it plugs in:

- Its content scripts go in this folder as `*.ts`. `build.mjs` bundles each one into `dist/content/<name>.js` as a
  classic script, which is what Chrome content scripts need.
- It registers them in `static/manifest.json` (`content_scripts` matches for the form hosts, plus any `permissions`
  it needs).
- `src/fill-context.ts` gives it the person's data from `chrome.storage.local`: their config (contact details and
  the answers only they gave, with EEO always "decline"), the job the page belongs to, and that job's one-page
  resume as a `File` ready for the resume upload field.

The rules it keeps: fill only from the person's own answers, never guess a required question (leave it and say
so), never get around a CAPTCHA or sign-in, and never press Submit. The person reviews and submits. Then they
press "I applied" on the job.
