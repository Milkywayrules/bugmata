# A browser test that fails on a busy machine may be right

- Status: covered by the [method of the 20-bug test](../research/twenty-bug-test/deep-research-brief.md#method), which grades every failure again alone
- Seen: 1

## What happened

In the [20-bug test](../research/twenty-bug-test/deep-research-brief.md) we graded browser tests three at a time. One correct test timed out while waiting for a table row, and then passed 20 of 20 runs alone. Another test failed because a page load was aborted. That came back when it ran alone, so that test really was unreliable.

## Why

Several browsers and app containers shared a few processor cores. We think that made the page too slow for the test, but we did not prove it.

## What prevents it

When we grade a reproduction test, a failure in a parallel run counts only after the same test also fails alone, from a fresh copy of the app.
