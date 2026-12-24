# A browser test that holds back requests must not stop watching halfway

- Status: covered by the `test` in [person.ts](../../apps/web/test/person.ts)
- Seen: 3

## What happened

Tests about a lost answer failed now and then in CI. The page still showed "Sending…" after 5 seconds, so it looked as if the page had stopped.

## Why

Playwright watches the requests of a page only while the page has a route. Our routes ended after one request, at the moment the page asked again. Chrome then sometimes lost the new request, and the page waited for an answer that never came.

We measured it on the CI machine with the same test. With routes that came and went, 7 of 100 runs got stuck, and the page had asked correctly each time. With one route that always stayed, none of 100 did. Hundreds of runs elsewhere did not show it, so running the test again would have told us nothing.

## What prevents it

The browser tests of the web app import `test` from `person.ts`, which keeps one route on every page. When a test about a handover fails, it prints the requests of the page.
