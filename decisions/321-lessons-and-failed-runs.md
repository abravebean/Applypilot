# Every fix leaves a lesson, and a failed run opens an issue

Kevin asked for a product that learns from its own mistakes. CLAUDE.md keeps at most 12 one-line lessons, because every
session reads them all; older ones go to `lessons.md` here. A pull request that fixes something must bring one, or say why not.

A failed run on `main` opens one issue per workflow with the job and step names, and closes when it passes again. Nothing else goes
in, since the repository is public. A weekly run in the private bot's repository reads them.

There is no new sample set: the tests already run fixed postings, resumes and mock forms on every push.
