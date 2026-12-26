# Fill reads long lists to the end (PR 394, Dec 26 2026)

- Many forms draw only the rows of a button's list that are on screen, or load more at its end. Fill saw the first few, so "Texas" or "United States" was left to the person as "no option".
- `everyOption` in `apps/extension/src/filler/fill-form.ts` scrolls an open list that has more than it shows: one jump to its end tells whether rows are missing, and only then does it go down screen by screen. At most 100 steps.
- The choice is still made from the whole list by the same rules, so a second match further down still stops a guess.
- Type-to-search boxes are not scrolled: there the answer is typed, which brings its row up.
- Practice form: `long-lists.html`. Not seen on a real employer form.
