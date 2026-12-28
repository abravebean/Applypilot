# 546: Our posts link to a page of their own

Kevin (Dec 28 2026) asked for more people on the site, by Instagram among others. A post's link opens `/ig/` or `/tt/`:
the jobs that post showed which are still open, and one search for more like them. Sending people to the home page would
have made them look for a job they had just seen. Posts are listed in `apps/web/src/posts.ts`.

Somebody new who comes that way is also counted in `count/new-ig.js` or `count/new-tt.js`, so we know which place brings
people. Nothing else is added to the request, and the privacy page says so. The pages are kept out of search engines.
