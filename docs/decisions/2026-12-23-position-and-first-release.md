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
| Page recording | The changes on the page from the moment QA presses Start. It is not a video. | Open: release 1 is proposed, and the owner decides |
| Reproduction test | The steps turned into a test that fails while the bug exists | 1, if the test below supports it |

Page recording was missing from the approved plan. It matters most for Firefox, where an extension cannot record a single tab as video.

## A test comes first

Before we build reproduction tests into the product, we turn 20 old, already fixed bugs into tests that fail on the broken build and pass on the fixed one.

| Result | What it means |
| --- | --- |
| 14 or more | Reproduction tests are the core of the product |
| 8 to 13 | Reproduction tests help, and people do part of the work |
| Fewer than 8 | Leave reproduction tests out and rely on the confirm step |

## Why

Every step of the loop exists somewhere, but we found no open source team product with all of it. The [research report](../research/rivals-and-positioning/deep-research-brief.md) has the evidence and its gaps.

## What we rejected

- "Capture bugs for AI" as the message, because several products already say it.
- MCP in release 1. A CLI covers the first users.

## What would make us reopen this

- A rival ships the same confirm step in an open source product for teams.
- QA people tell us that they don't want the last word.
