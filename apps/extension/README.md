# Browser extension

For Chrome 126 and Firefox 140, and newer versions of both. AGPL-3.0. QA will use it to record a bug and send it to a project. This version can only connect the browser to a project.

```mermaid
flowchart LR
  I[Install] --> O[Settings open in a tab]
  O -->|address of the server| B[Browser asks for permission<br/>for this one address]
  B --> S[Sign-in window, page /connect]
  S -->|code| T[Project token for 90 days<br/>may only create reports]
  T --> N[Same tab: pin the button,<br/>then record a bug]
```

## Run it

| To | Run in this folder |
| --- | --- |
| work on it in Chrome or Firefox | `bun run dev` or `bun run dev:firefox` |
| build both into `.output/` | `bun run build` |
| make the zip files for the stores | `STORE_FIREFOX_ID=... bun run zip`. Never zip `.output/` by hand, because it has the ids for development |
| test in Chromium and Firefox | `bun run test:browser`, after `bun scripts/dev-services.ts` in the root |

Set `VITE_PRACTICE_URL` in a build to link to a practice shop, from [apps/practice](../practice/README.md), in the settings.

To load a build by hand, open `chrome://extensions`, turn on developer mode and load `.output/chrome-mv3`. In Firefox, open `about:debugging` and load `.output/firefox-mv3/manifest.json`.

## Rules

- **Few permissions.** After the installation it can reach no site at all. It asks for one server when a person connects to it, and gives that permission back when they disconnect. A new permission needs a security review, and the build stops until its check in [wxt.config.ts](wxt.config.ts) is changed too.
- **The token stays out of web pages.** It lies in IndexedDB of the extension. `storage.local` would be open to code that we run inside a web page.
- **The ids in [ids.ts](ids.ts) are for development and never change.** The stores use [other ids](../../docs/decisions/2026-12-23-extension-ids.md). A sign-in returns to an address that follows from them, and the server accepts only known addresses (`EXTENSION_REDIRECTS`). A server for store users needs the addresses of the store ids, and only those: anyone can build an extension with the ids in this folder.
- **Test builds are separate.** Only they may reach this machine without asking, because a test cannot press a button in the question of the browser.

The icons come from [brand/](../../brand/README.md), which has [its own license](../../brand/LICENSE.md).

## Tests

The tests use a real API and a simple page in place of `/connect`. Playwright drives Chromium. It cannot load an extension in Firefox, so Selenium drives a Firefox in Docker there. They use the ports 4603 to 4605.

## Not here yet

Recording, screenshots, video, removing secrets, the check screen and sending a report. The page `/connect` in the web app is also still missing, so connecting works only in the tests.

Firefox shows what an extension collects when a person installs it. Extend `data_collection_permissions` in [wxt.config.ts](wxt.config.ts) in the same change that adds recording.
