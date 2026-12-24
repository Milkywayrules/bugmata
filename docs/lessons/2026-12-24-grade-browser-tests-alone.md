# A browser test that fails on a busy machine may be right

- Status: open
- Seen: 2

## What happened

In the [20-bug test](../research/twenty-bug-test/deep-research-brief.md) we graded browser tests three at a time. A correct test failed because the page was too slow, and it passed 20 of 20 runs alone. Another failure looked the same but came back when the test ran alone, so that test really was unreliable. An earlier trial of ours also had false failures from grading in parallel.

## Why

Several browsers and app containers shared a few processor cores, so waits inside the tests ran out.

## What prevents it

When we grade a reproduction test, a failure in a parallel run counts only after the same test also fails alone, from a fresh copy of the app.
