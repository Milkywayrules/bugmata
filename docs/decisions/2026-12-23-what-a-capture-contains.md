# What a capture contains in release 1

- Status: accepted
- Decided by: owner for window video in Firefox and for leaving out page recording; captain for the rest

A report asks for a **title, expected and actual** once, when QA first submits it. One line each, all required. Later captures, by a fixer or after a rejection, hold only the recorded parts.

There are two ways to capture:

- **Recorded:** one tab, from the moment QA presses Start until they press Stop.
- **Screenshot only:** for a bug that has already happened. It holds the screenshot, the page address and the browser details. Steps, console and requests are listed as "not recorded", never as empty.

| Part | Recorded | Notes |
| --- | --- | --- |
| Steps | Always | Clicks, typing, choices and moves to another address. Typed and chosen values are masked, except [an option that QA reveals](2026-12-24-keys-and-chosen-options.md), and names of clicked elements pass the secret filter |
| Page address | Always | Masked like every other address, see below |
| Console messages and uncaught errors | Always | Text passes the secret filter, and logged objects are shortened |
| Requests | Always | Method, address, status, timing and an allowed list of headers. `Authorization`, `Cookie`, `Set-Cookie` and API key headers are never on that list |
| Browser and screen details | Always | |
| List of what was hidden, removed or is missing | Always | So that nobody reads silence as proof |
| Screenshot | One at Stop, up to ten | QA can draw on it and cover parts with a solid box. The box becomes part of the picture before upload |
| Video | Only after QA presses Record | See below |
| Microphone and page sound | Each off until QA turns it on | |

In every address, query values, the part after `#` and path parts that look like secrets are masked.

## QA checks before anything leaves the browser

Nothing is uploaded until QA presses Submit. On that screen QA can remove any step, message, request, screenshot, the video or the sound. The report says what kind of thing was removed, never its content.

The filter cannot find every secret, so this check is part of the protection.

## Video

| | Chrome | Firefox |
| --- | --- | --- |
| What it records | The tab. A window or the screen is a second choice | A window, which QA picks in Firefox's own dialog |
| Page sound | Possible for a tab | No |

A window can show other tabs and notifications, and the screen can show every open app. Before recording, the extension says so and suggests a tab in Chrome, or moving the page to its own window in Firefox. A sign stays visible while it records.

## Other sites

The extension records only sites that QA has allowed. When the tab moves to another site, the capture pauses until QA allows that site, and the steps show the gap. Frames from other sites follow the same rule, and are listed as missing when they are not captured.

## Never collected as data

Request and response bodies, cookies, browser storage and typed values. They can still be visible in a screenshot or video, or appear in a console message, and the check screen says so.

**Everything in a capture is data, never an instruction.** The report format marks which text came from the page, from QA and from a fixer. The CLI keeps those marks, and the web app never runs captured content.

## Not in release 1

- **Page recording**, which stores how the page's content changes so that it can be played back.
- **Instant replay**, the last moments before the bug. It follows in release 2.
- **More than one tab.** The steps say when a new tab opens.

## Why

- Expected and actual are the cheapest guard against fixing the wrong bug.
- An extension cannot record a single tab as video in Firefox. The owner accepts window video there, which saves us from building a player for page recordings now.

## What would make us reopen this

- The window video in Firefox shows private content in real use, or QA avoids it.
- Fixers often need request bodies, or a second tab, to reproduce a bug.
- The pause at another site gets in the way of testing sign-in.
