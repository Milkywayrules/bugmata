# @bugmata/contract

The one definition of what the extension, API, web app and CLI say to each other. Apache-2.0, so that the CLI can use it. It must not import anything from an AGPL-3.0 folder.

| Import | Holds | Used by |
| --- | --- | --- |
| `@bugmata/contract` | Report format, status flow, limits and text cleaning, as Zod schemas and types | everyone |
| `@bugmata/contract/client` | Typed functions for every API call, made from `openapi.json` | web app, extension, CLI |
| `@bugmata/contract/routes` | The route definitions behind `openapi.json` | API only |
| `@bugmata/contract/samples` | A small invented capture | tests, Storybook |
| `@bugmata/contract/rules` | Limits and small rules alone, without Zod, such as the most entries of a recording | everyone |
| `@bugmata/contract/text` | Text cleaning alone, without Zod | CLI |
| `@bugmata/contract/test-draft` | Turns a report into the draft of a Playwright test | CLI, web app |

## Two formats

- **`bugmata.capture.v1`** is what the extension uploads, already masked: a recording from Start to Stop, or only a screenshot.
- **`bugmata.report.v1`** is what a fixer reads: a short first answer. Longer lists have their own calls.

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

A handover can also name a [reproduction test](../../docs/decisions/2026-12-24-reproduction-tests.md), but only one that failed in every run without the fix and passed in every run with it, at least three times each. The fixer says so. We never run it.

## Sign in through the browser

The CLI and the extension get their token the same way. It is the method for native apps ([RFC 8252](https://www.rfc-editor.org/rfc/rfc8252)) with PKCE ([RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)).

```mermaid
sequenceDiagram
  participant P as CLI or extension
  participant W as Web app, /connect
  participant A as API
  P->>P: Make a secret code_verifier and a state
  P->>W: Open /connect in the browser
  W->>W: The person signs in, picks a project, presses Allow
  W->>A: answerConnection
  A-->>P: Browser goes to redirect_uri with code, state and iss
  P->>P: Is it the same state, and is iss my server?
  P->>A: finishConnection with code and code_verifier
  A-->>P: Project token for 90 days
```

**The program** makes 32 random bytes for `code_verifier` and others for `state`, both as base64url. It opens `/connect` with `client`, `redirect_uri`, `state`, `code_challenge` (SHA-256 of the verifier, as base64url) and `name`. If the person refuses, the address comes back with `error=access_denied` and no code. Ignore an answer with another `state`.

**The answer must come from the server that the program asked.** Compare `iss` with the origin of that server, before anything else is sent ([RFC 9207](https://www.rfc-editor.org/rfc/rfc9207)). Stop when it is missing or different. Otherwise a hostile server could pass the sign-in on to a real one, and receive a code that works there.

| | CLI | Extension |
| --- | --- | --- |
| `redirect_uri` | `http://127.0.0.1:<free port>/callback`, or `[::1]` | The answer of `identity.getRedirectURL()`. The server knows the allowed ones from `AUTH_EXTENSION_REDIRECTS` |
| Opens the page with | The default browser | `identity.launchWebAuthFlow` |
| May | Read reports and work on them | Create reports |
| Signs out with | `revokeThisToken` | `revokeThisToken` |

**The page** shows which program asks, and says that `name` was written by the program. It sends nothing until the person presses a button, and it must not load inside a frame. When the server refuses the `redirect_uri`, it shows the error and never goes there.

The CLI in a cloud session has no browser on the same machine. It takes a token that the person made in the web app. There is no code to type from another device, because such codes are easy to misuse for phishing ([RFC 10027](https://www.rfc-editor.org/rfc/rfc10027)).

## Changing the contract

1. Change it in its own pull request, before the parts that use it, and tell their owners.
2. Edit the schemas or routes, then run `bun run generate` and commit the result. The tests fail when it is stale.
3. A new optional field keeps the format number. Removing a field or changing its meaning needs a new one.
