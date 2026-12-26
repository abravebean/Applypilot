# A phone number or start date in three boxes (PR 396, Dec 26 2026)

- Some forms ask for a phone number as area code, prefix and line number, or a start date as month, day and year. Fill put the whole number in the first box or left all three. The rule comes from the private bot, where it has a test of its own.
- `core/apply/split-boxes.ts` marks three boxes only when they stand side by side under one heading: a phone heading with boxes that take 3, 3 and 4 characters, or a heading that asks when they can start. "Start date" alone may be an old job's, so it stays the person's.
- The start day is their own notice from today, never a weekend. Without a notice, or with a number that isn't ten digits, all three are left.
- A part is never remembered for other forms: "Month" says nothing there. The report names it "Earliest start date: Month".
- Practice form: `split-boxes.html`. Not seen on a real employer form.
