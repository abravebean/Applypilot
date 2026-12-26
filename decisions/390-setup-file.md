# The Fill setup as a file (PR 390)

- The Fill page saves the whole setup (contact, answers, resume, remembered answers) as one JSON file and loads it back. No account and no sync: the file goes only where the person puts it.
- Loading checks the whole file first and changes nothing if it can't be read. It asks before replacing a setup.
- Remembered answers pass the same check as typed ones (`remember()` in core), so a file can't bring in an answer we never keep.
- Any tool may write this file (`app: applypilot-fill`, `v: 1`). A change to its shape needs a new `v` and must still read the old one.
