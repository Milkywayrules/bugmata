# QA has the last word, and release 1 is the whole loop in its smallest form

- Status: accepted
- Decided by: owner

## Position

The person who found the bug decides when it is fixed. An engineer or an AI can do the fixing.

## Release 1

- Capture in Chrome and Firefox, with secrets removed before upload.
- A web app with reports, an assignee and the confirm screen. That screen shows the original capture, the bug before the fix and the result after it, side by side.
- A CLI and a skill file for AI coding tools.

Instant replay, Telegram, issue trackers and a small read-only MCP server follow in release 2.

## Three things that sound alike

| Term | Meaning | Release |
| --- | --- | --- |
| Instant replay | The last moments before the bug, kept by an always-on buffer | 2 |
| Page recording | How the page's content changes from the moment QA presses Start, stored so that it can be played back. It is not a video. | Not in release 1 |
| Reproduction test | The steps turned into a test that fails while the bug exists | 1, if the test below supports it |

The owner chose window video for Firefox instead of page recording. The details are in [what a capture contains](2026-12-23-what-a-capture-contains.md) and [what happens when QA rejects a fix](2026-12-23-when-qa-rejects-a-fix.md).

## A test comes first

Before we build reproduction tests into the product, we turn 20 old, already fixed bugs into tests that fail on the broken build and pass on the fixed one.

| Result | What it means |
| --- | --- |
| 14 or more | Reproduction tests are the core of the product |
| 8 to 13 | Reproduction tests help, and people do part of the work |
| Fewer than 8 | Leave reproduction tests out and rely on the confirm step |

Result on 2026-12-24: 19 of 20 from a recording with the real extension, so reproduction tests are the core of the product. The title alone gave 15 of 20, and a good written report gave 20 of 20. The [test report](../research/twenty-bug-test/deep-research-brief.md) explains the numbers and what is still untested.

## Why

Every step of the loop exists somewhere, but we found no open source team product with all of it. We compared the public pages of ten similar products on 2026-12-23 and tried none of them. The full comparison is [kept privately](2026-12-24-business-files-are-private.md).

## What we rejected

- "Capture bugs for AI" as the message, because several products already say it.
- MCP in release 1. A CLI covers the first users.

## What would make us reopen this

- A rival ships the same confirm step in an open source product for teams.
- QA people tell us that they don't want the last word.
