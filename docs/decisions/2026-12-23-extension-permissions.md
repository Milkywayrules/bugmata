# The extension records with three permissions and asks for each site

- Status: accepted. A fourth permission, `storage`, [came later](2026-12-24-storage-permission.md)
- Decided by: captain, within the [founding decisions](2026-12-23-founding-decisions.md)

| Permission | Why |
| --- | --- |
| `activeTab` | A screenshot of the tab in which QA presses our button |
| `scripting` | Puts the recorder into the pages of an allowed site, only during a recording |
| `identity` | The sign-in window |
| Each site, asked when QA first records it | Reading steps, requests and console messages there |

The video uses the browser's own window for sharing (`getDisplayMedia`), which needs no permission.

Firefox shows what an extension collects at the installation. We name sign-in details, visited pages, page content, clicks and typing, and personal details, because a video can hold a voice. Nothing of it leaves the browser before QA presses Submit.

## Why

At the installation neither store warns about reading any website. QA sees a question only for the site with the bug. Tests in Chromium 159 and Firefox 162 showed that this is enough.

## What we rejected

- **`tabCapture`** for the video. Firefox does not have it, and Chrome then warns about access to all websites.
- **`webRequest`** for the requests. It shows only servers whose site is allowed, so an API on another address would be missing without a word. Reading them in the page finds those too.
- **`tabs` or access to all sites.** Both warn about the history or about every website.
- **The browser's debugger**, which sees everything but shows a warning bar and exists only in Chrome.

The price is that we miss requests from workers. The report says so.

## What would make us reopen this

Many reports that lack a request which only `webRequest` or the debugger could show.
