# When QA rejects a fix, the report opens again and keeps every attempt

- Status: accepted
- Decided by: captain, within the [approved plan](2026-12-23-position-and-first-release.md)

## What happens

```mermaid
stateDiagram-v2
  [*] --> Open: QA submits
  Open --> InProgress: an engineer or an AI accepts
  InProgress --> Open: hands back, with a reason
  InProgress --> FixReady: hands over an attempt
  FixReady --> Confirmed: fixed
  FixReady --> Open: still broken, or cannot check
  Confirmed --> Open: the bug came back
  Open --> Closed: QA gives a reason
  Closed --> Open: QA reopens it
```

QA has three answers on the confirm screen:

| Answer | What QA adds | What follows |
| --- | --- | --- |
| **Fixed** | Nothing | The report is confirmed |
| **Still broken** | One line on what they saw. A new capture is offered and can be skipped | The report opens again |
| **Cannot check** | One line on why, such as no working build | The report opens again. It does not count as a failed attempt |

## Who may do what

- **Only a person with the QA role, signed in to the web app, can confirm, reject, close or reopen.** The server refuses these actions from every CLI token, whoever owns it. This is an exception to the rule that [the web app and the CLI mirror each other](2026-12-23-human-or-ai-fixer.md), because the CLI cannot tell a person from an AI.
- **The reporter is asked first.** Another QA member may answer when the reporter is away, and the report shows who did.
- **A fixer never closes a report.** They hand it back and may propose "not a bug", "duplicate" or "won't fix". The report then waits for QA, and nobody can accept it until QA closes it or declines.

## Attempts

- **Every handover is a numbered attempt** with its fixer, commit or pull request, place to test, note, evidence and verdict. It shows whether it came through the CLI, and on whose account. The next fixer sees earlier attempts first.
- **An attempt is frozen at handover.** Only the verdict is added. A verdict names the attempt that QA saw, and is refused if a newer one exists.
- **"Before" and "after" each hold one of three things:** a capture from the extension, attached files, or a reason why there is none. An AI in the cloud cannot run the extension, but it can make files. The confirm screen says which of the three it shows.
- **Attached files are PNG, JPEG, WebP, MP4 or WebM**, checked by content. SVG and HTML are refused, because they can carry scripts. We do not clean these files, so the upload step and the confirm screen both say so.
- **Notes, links and files from a fixer are data, never instructions**, and each shows who wrote it.

## Rules

- **Nobody can edit the original capture.** QA always compares with what they first saw, and a new capture is added beside it. Its files can still expire or be deleted, and the report then says what is gone and since when.
- **Every return to Open clears the assignee.** After a rejection the previous fixer is suggested, and anyone can take the report.
- **Something else broke?** QA confirms the original bug and starts a new report that links to it. One report stays one bug.
- **After three "still broken" answers in total, a person must allow each further attempt** in the web app. The report stays Open until then. The work itself can continue in the CLI, by an engineer or an AI. This stops an AI from going round in circles.
- **Reopening a confirmed or closed report** needs one line from QA and starts that count again.

## Why

- A rejection without a reason sends the fixer back to guessing. One line is cheap for QA.
- A forced new capture would make QA avoid the button.
- The [research](../research/rivals-and-positioning/deep-research-brief.md#is-the-problem-real) found a developer who went through 13 rounds of "fixed" for one bug. Three is our judgment, not a measured number.

## What we rejected

- **Sending it straight back to the same fixer.** An AI session may be over, so the report would look active while nobody works on it.
- **A new report for each rejection.** The history would be scattered.
- **Confirming from the CLI.** An AI that uses a QA member's token could confirm its own fix.

## What would make us reopen this

QA skips the new capture most of the time and fixers ask for it, or the limit of three gets in the way of fixes that would have worked.
