# Fill remembers the details of each past job and school

On a real Paylocity form (Jan 1, 2027) Fill copied three jobs, and the person still typed each employer's phone, street,
reason for leaving and a school by hand, as on every such form.

- **Kept with that one job or school** (`core/apply/past.ts`): employer's phone, website, address, reason for leaving, "may
  we contact"; school type, area, degree, graduated, place. Listed as "Reason for leaving (Cook, Blue Fork)", with Forget.
  Never pay, supervisors or references. Never used for another employer or school.
- **A school they add to a form** that the resume doesn't name (a high school) is added on the next form too.
- **School facts are no longer kept without their school**: one school's name could be put beside another's degree.
- **Street and ZIP** typed on a form are used next time when setup has none.
- **A bootcamp line** is read as a school with its course. Whether they graduated is left to them.
- **"County: MT"** was the browser's autofill, we think: a state's two letters are never kept as a county.
- **The phone's bookmark has a size limit** (200,000 characters) and was at it. Offering, keeping and checking a letter's
  tone are handed to `fillForm` by the extension (`learning`, `toneOf`), so the bookmark doesn't carry them.
