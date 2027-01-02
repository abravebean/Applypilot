# Fill adds the high school and the certifications

A person filled a second form and the certificate and the high school were still missing (Jan 1, 2027).

- **"Certifications & Awards Earned"** (and close wordings) gets the certifications the resume names, as it writes them.
  Numbers, dates and "which are you working toward?" stay theirs. Only a text box, never a list, tick or file.
- **High school**: one typed before schools were kept with their details (#592) was a plain "School Name". Its name says what
  it is, so it becomes a school of its own. "Degree obtained: High School" kept beside it means they graduated, since forms ask
  that only after a Yes. Two high schools, or a name that doesn't say so: nothing is moved.
- **The Fill page** has "Your high school" while none is known, for people whose resume leaves it out.
- **A page that reads the resume itself** (Paylocity does) wrote the jobs and the school first, and Fill then left them
  alone, with what the person had said on earlier forms unused. Now it fills what is empty there, puts their own earlier answer
  over the page's guess ("Graduated: Yes" for a bootcamp), and marks what equals the resume as filled, not "check".
  Anything the page wrote differently is still to check, and what they typed on this form is never replaced.
- **State** lists go by letters on some pages ("TX"): both ways are tried, and only the same state is picked.
- **Certifications as tags** (react-widgets): typed one by one with Enter, tried on that library's own code. We haven't seen the
  real box on Paylocity, so this is a well-founded guess.
- Extension-only code is in `filler/past-forms.ts`, as the phone's bookmark is at its size limit.
