# What a capture contains in release 1

- Status: accepted
- Decided by: owner for window video in Firefox and for leaving out page recording; captain for the rest

A capture covers one tab, from the moment QA presses Start until they press Stop. Nothing leaves the browser until QA has looked at it and presses Submit.

| Part | Release 1 | Notes |
| --- | --- | --- |
| Title, expected and actual | Required | One line each |
| Steps | Always | Clicks, typing, choices and page changes. Typed values are masked |
| Console messages and uncaught errors | Always | |
| Requests | Always | Method, address with masked values, status, timing and an allowed list of headers |
| Browser and screen details | Always | |
| List of what was hidden or is missing | Always | So that nobody reads silence as proof |
| Screenshot | One at Stop, up to ten | QA can draw on it, cover parts with a solid box, or remove it |
| Video | Only after QA presses Record | See below |
| Microphone | Off until QA turns it on | |

A capture needs at least a screenshot or steps. A bug that has already happened can therefore be reported with a screenshot alone.

## Video

| | Chrome | Firefox |
| --- | --- | --- |
| What it records | The tab. A window or the screen is a second choice | A window |
| Page sound | Yes, for a tab | No |

A window can show other tabs and notifications. Before recording, the extension says so and suggests moving the page to its own window.

## Never captured

Request and response bodies, cookies, browser storage and typed values.

## Not in release 1

- **Page recording**, the page's changes from the moment QA presses Start.
- **Instant replay**, the last moments before the bug. It follows in release 2.
- **More than one tab.** The steps say when a new tab opens.

## Why

- Expected and actual are the cheapest guard against fixing the wrong bug.
- An extension cannot record a single tab as video in Firefox. The owner accepts window video there, which saves us from building a player for page recordings now.

## What would make us reopen this

- The window video in Firefox shows private content in real use, or QA avoids it.
- Fixers often need request bodies, or a second tab, to reproduce a bug.
