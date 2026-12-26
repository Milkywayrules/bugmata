# Browser extension

For Chrome 126 and Firefox 140, and newer versions of both. AGPL-3.0. QA uses it to record a bug and send it to a project.

```mermaid
flowchart LR
  I[Install] --> O[Settings open in a tab]
  O -->|address of the server| B[Browser asks for permission<br/>for this one address]
  B --> S[Sign-in window, page /connect]
  S -->|code| T[Project token for 90 days<br/>may only create reports]
  T --> N[Same tab: pin the button,<br/>then record a bug]
```

## How a recording goes

```mermaid
flowchart LR
  P[Popup] -->|Record| A[Browser asks for<br/>this one site]
  A --> W[Steps, requests and console<br/>go to the store in the browser]
  A -->|with video| V[Tab for the video]
  V --> W
  W -->|Stop| C[QA checks everything,<br/>covers and removes]
  C -->|Submit| S[Server and file storage]
```

When the recorded tab closes, the recording stops and waits for the check. When the connection is lost, nothing is sent and the report stays in the browser until QA submits it again.

| Part | Where | What it does |
| --- | --- | --- |
| Background | [capture/recorder.ts](src/capture/recorder.ts) | Starts, pauses and stops. It checks each message from a page, because the page could have written it |
| In the page | [in-page.ts](src/entrypoints/in-page.ts) | Sees requests and console messages, by standing in front of `fetch`, `XMLHttpRequest` and `console` |
| Beside the page | [capture/watch-tab.ts](src/capture/watch-tab.ts) | Sees steps, and hides secrets before anything leaves the page |
| Store | [capture/store.ts](src/capture/store.ts) | IndexedDB of the extension, so that a crash or a closed browser loses little |
| Video | [entrypoints/video](src/entrypoints/video) | One tab in Chrome, one window in Firefox |
| Check | [entrypoints/check](src/entrypoints/check) | Shows everything, and sends it |

The browser may stop the background at any time, also in the middle of a message. So the script beside the page sends an entry again when no answer comes, up to three times in a row. At the end it waits up to two seconds for the last answers. Each message names its recording, so that nothing late gets into the next one.

Our scripts run only in allowed sites and only during a recording. On any other site the recording pauses, and a video turns black and silent. The browser tells us about another site only after it is there, so a piece of video is stored only once we saw that the tab was still on an allowed site. That costs up to half a second of video before QA leaves, more on a busy machine, and up to about two seconds after they come back, until the page is painted.

**What it does not see:** requests from workers, `sendBeacon`, `WebSocket` and the loading of images, scripts and pages. Frames from sites that QA did not allow. A page can also notice the recorder and switch off its view of requests and console messages. Whatever happened before QA pressed Record. The report lists worker requests and frames as missing.

**Sending again is safe.** The report is fixed before its first byte leaves, and the server knows it by its id. So a second try never makes a second report.

The shortcuts are Alt+Shift+U for the popup, Alt+Shift+K to record or stop, and Alt+Shift+S for a screenshot. People can change them, and Chrome leaves out keys that another extension holds. So the settings page shows the keys that the browser tells us, and opens the place to change them. Firefox does not say when another extension holds the same keys.

## Run it

| To | Run in this folder |
| --- | --- |
| work on it in Chrome or Firefox | `bun run dev` or `bun run dev:firefox` |
| build both into `.output/` | `bun run build` |
| make the zip files for the stores | `STORE_FIREFOX_ID=... bun run zip`. Never zip `.output/` by hand, because it has the ids for development |
| test in Chromium and Firefox | `bun run build:test && bun run test:browser`, after `bun scripts/dev-services.ts` in the root. The second command alone tests the last build |

Set `VITE_PRACTICE_URL` in a build to link to a practice shop, from [apps/practice](../practice/README.md), in the settings.

To load a build by hand, open `chrome://extensions`, turn on developer mode and load `.output/chrome-mv3`. In Firefox, open `about:debugging` and load `.output/firefox-mv3/manifest.json`.

## Rules

- **Few permissions.** After the installation it can reach no site at all. It asks for one server when a person connects to it, and gives that permission back when they disconnect. It asks for each site that they record, and they can take that back in the settings. The [decision](../../docs/decisions/2026-12-23-extension-permissions.md) says what each permission is for. A new one needs a security review, and the build stops until its check in [wxt.config.ts](wxt.config.ts) is changed too.
- **The token stays out of web pages.** It lies in IndexedDB of the extension. `storage.local` would be open to code that we run inside a web page.
- **The ids in [ids.ts](ids.ts) are for development and never change.** The stores use [other ids](../../docs/decisions/2026-12-23-extension-ids.md). A sign-in returns to an address that follows from them, and the server accepts only known addresses (`AUTH_EXTENSION_REDIRECTS`). A server for store users needs the addresses of the store ids, and only those: anyone can build an extension with the ids in this folder.
- **Test builds are separate.** Only they may reach this machine without asking, because a test cannot press a button in the question of the browser.

The icons come from [brand/](../../brand/README.md), which has [its own license](../../brand/LICENSE.md).

## Tests

The tests use a real API and the built web app, so run `bun run build` in the root first. Playwright drives Chromium. It cannot load an extension in Firefox, so Selenium drives a Firefox in Docker there. They use the ports 4603 to 4605. [chrome.ts](test/chrome.ts) and [firefox.ts](test/firefox.ts) press the buttons in the real popup, which neither tool can do by itself. The loop test in [apps/practice](../practice/README.md) uses them too, with the same build from `build:test`.

A browser driver changes a `<select>` with events that a page could also make, and the recorder ignores those. Use the keyboard in a test.

## Calendars

Calendars have no role of their own, so [calendar.ts](src/capture/calendar.ts) counts their cells: 28 days, 12 months or 9 years of the same make. A picked cell is a choice without a name. Buttons near it, lists of films with their year, page numbers that go on after 31, and dropdowns keep theirs. Exactly 28 to 31 numbered buttons, or 9 links that are only years, look like a calendar and lose their names. So does a numbered list that long with a month near it. Whole dates and times are hidden in every name, because the button of a date field often repeats what was picked.

## Rich text editors

Many editors handle a key, a cut or a paste themselves, and then the browser sends no `input` event. So [watch-tab.ts](src/capture/watch-tab.ts) also looks at the text a moment after each key that can change it. An editor such as Monaco keeps its text outside the field, and there a key that the editor took over counts as typing. Monaco also says that it has suggestions, so its arrow keys have no name. Tried with Tiptap, Lexical, CodeMirror, Slate, Quill and Monaco.

A typing step also says when the person left the field empty, but not when the page emptied it. Fields where even that tells something have no mark: see [the decision](../../docs/decisions/2026-12-24-a-field-that-was-left-empty.md).

## Chosen options

A step only says that someone chose, never what. The option travels beside its step, and the background puts it into `storage.session` ([choices.ts](src/capture/choices.ts)). That stays in memory, and code inside a web page cannot read it. On the check page QA can show one option at a time, and only a shown one goes into the report. All of them are deleted when QA submits or deletes the recording, when the next recording starts and when the browser closes. A check page that is still open keeps them until it closes. After a submit that got no answer, the report waits on the disk as QA submitted it, with the shown options, until it arrives or QA deletes it. Days in a calendar cannot be shown yet.

## Not here yet

- **License notices.** `mediabunny` is under MPL-2.0 and `dom-accessibility-api` under MIT. Both texts have to be in the package before the first release in a store.
- **Browser and system details in Firefox.** Mozilla may count them as `technicalAndInteraction`, which people can refuse. Check that before the first release in its store.
