# A report names keys that type nothing, and a chosen option only when QA reveals it

- Status: accepted
- Decided by: captain

This changes one part of [what a capture contains](2026-12-23-what-a-capture-contains.md). Everything else there stays.

| What | In a report |
| --- | --- |
| A key that types nothing, such as Tab, Escape, Enter or an arrow | Its name, from a [fixed list](../../packages/contract/src/capture.ts) |
| A letter, digit, sign or the space bar | Never. The step says only that a key was pressed |
| Any key in a password field | Never its name |
| An arrow or another key that moves the choice in a dropdown or a similar list | Never its name while the choice is hidden, because the number of presses gives the choice away |
| The option chosen in a dropdown | Hidden. QA can reveal it for one step on the check screen, before anything is sent |

QA sees a revealed option next to its step, and it passes the same filter for secrets as page text. The extension never reveals one by itself, and does not remember the answer for the next recording.

## Why

In our test with 20 real bugs, a title alone missed five bugs, and three of those needed a pressed key or a chosen option. For two of them, the pressed key was the whole bug.

A chosen option can be private, such as a diagnosis, a country or the name of a customer. The extension cannot tell these from harmless ones, but QA can.

## What we rejected

- **Sending every chosen option:** private choices would leave the browser when nobody looks.
- **All keys:** together they spell what someone typed.
- **A setting that always reveals options:** people forget that it is on.

## What would make us reopen this

- QA rarely reveals an option that the fixer then has to ask for.
- A key that is not on the list turns out to matter for real bugs.
