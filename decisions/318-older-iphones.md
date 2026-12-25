# The site works in Safari from iOS 15.4

Safari before iOS 16.4 can't read a lookbehind (`(?<!…)`) in a pattern. Core's rules use about 200 of them, so every page
script stopped at its first one: search did nothing, My jobs stayed on "Loading…". It also can't unpack a job's file.

The rules stay as they are, and new ones may use lookbehinds. A short check in the page's head gives only such a browser one
more file (`client/old.ts`): a `RegExp` that lets the browser search with the lookbehinds taken out, then settles each place
found by the standard's own rules (`old/regexp.ts`), and an unpacker (pako, which the PDF writer already brought in).
Rewriting the patterns by hand was the alternative: 200 chances to change what a rule matches, and every new rule a trap.
Current browsers download nothing more.

Older than iOS 15.4, and on the phone Fill pages (their bookmark runs on employers' pages, without that file), a line at
the top says the browser is too old.

Also found: the PDF reader needs `Iterator`, which Safari has only since 18.4, so a PDF resume could not be read on any
iPhone not updated since early 2025. `client/pdf-help.ts` adds it where missing.
