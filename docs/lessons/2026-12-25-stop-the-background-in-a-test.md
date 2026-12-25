# The browser stops our background in the middle of a message

- Status: covered by the test "loses no step when the browser stops our background" in [record-chrome.spec.ts](../../apps/extension/test/record-chrome.spec.ts)
- Seen: 1

## What happened

One of 133 tests on GitHub failed, because a report had no step for a choice that somebody had made. Hundreds of repeated tests on a busy machine all passed. We don't know for certain what happened in that run, but the search found a real way to lose steps: one message without an answer ended the whole recording, and nobody was told.

## Why

Our tests ran the background without a break. In a browser of a person it stops and starts all the time.

## What prevents it

- A test now stops the background again and again, right after clicks and choices.
- Another test lets a page sleep and wake up, because the tests had turned that off too. The first version of this fix mixed up two recordings there.
- The loop test prints what a report holds when something is missing, so that the next rare failure says more.
- When a rare failure does not come back, break each part on purpose instead of repeating the test more often.
