# The extension keeps chosen options in memory, with the `storage` permission

- Status: accepted
- Decided by: captain, within the [founding decisions](2026-12-23-founding-decisions.md)

This adds one permission to [the first three](2026-12-23-extension-permissions.md). Everything else there stays.

| Permission | Why |
| --- | --- |
| `storage` | Only for `storage.session`, which holds the options chosen in dropdowns until QA submits or deletes the recording |

## Why

A chosen option can be private, so [it stays in memory](2026-12-24-keys-and-chosen-options.md) until QA reveals it. The browser stops the background of an extension after about 30 seconds without work, and its variables are gone then. `storage.session` is memory that survives this and ends with the browser, or when the extension is updated or turned off. Web pages, and our own code inside them, cannot read it.

No store shows a warning for this permission. It gives no access to any site.

Two copies live elsewhere, and both are of use only to QA. A check page that is open holds the options until it closes. A report that QA submitted and that got no answer waits on the disk with the options that QA showed, because it has to go out again exactly as it was.

The permission would also open `storage.local`. We do not use it, because our code inside a web page could read it.

## What we rejected

- **IndexedDB**, where the rest of a recording lies. It writes to the disk, and an option that QA never reveals should not be there.
- **`storage.local`.** It writes to the disk too, and our code inside a web page could read it.
- **Variables in the background.** The option would often be gone when QA wants to reveal it.

## What would make us reopen this

A browser that writes `storage.session` to the disk, or that opens it to web pages.
