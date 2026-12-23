# @usetarsee/contract

The one definition of what the extension, API, web app and CLI say to each other. Apache-2.0, so that the CLI can use it. It must not import anything from an AGPL-3.0 folder.

| Import | Holds | Used by |
| --- | --- | --- |
| `@usetarsee/contract` | Report format, status flow, limits and text cleaning, as Zod schemas and types | everyone |
| `@usetarsee/contract/client` | Typed functions for every API call, made from `openapi.json` | web app, extension, CLI |
| `@usetarsee/contract/routes` | The route definitions behind `openapi.json` | API only |
| `@usetarsee/contract/samples` | A small invented capture | tests, Storybook |

## Two formats

- **`usetarsee.capture.v1`** is what the extension uploads, already masked: a recording from Start to Stop, or only a screenshot.
- **`usetarsee.report.v1`** is what a fixer reads: a short first answer. Longer lists have their own calls.

Everything that a page, QA or a fixer wrote sits under `untrusted`, grouped by who wrote it. An empty list means that nothing happened, and `null` means that nobody recorded it.

## Status

```mermaid
stateDiagram-v2
  [*] --> open: QA sends a capture
  open --> in_progress: accept
  in_progress --> open: hand_back
  in_progress --> fix_ready: hand_over
  fix_ready --> confirmed: confirm (QA)
  fix_ready --> open: still_broken or cannot_check (QA)
  open --> closed: close (QA)
  confirmed --> open: reopen (QA)
  closed --> open: reopen (QA)
```

No token can take a QA action. Two things keep an open report from being accepted:

| `blocked` | Why | What ends it |
| --- | --- | --- |
| `close_proposed` | A fixer handed it back and proposed to close it | QA closes it or declines |
| `attempt_limit` | QA has rejected three or more fixes | A person allows one more attempt in the web app |

A verdict names the attempt that QA looked at, and is refused when a newer one exists.

Each handover carries evidence from before and after the fix: a capture from our extension, attached images or video, or a reason why there is neither.

## Changing the contract

1. Change it in its own pull request, before the parts that use it, and tell their owners.
2. Edit the schemas or routes, then run `bun run generate` and commit the result. The tests fail when it is stale.
3. A new optional field keeps the format number. Removing a field or changing its meaning needs a new one.
