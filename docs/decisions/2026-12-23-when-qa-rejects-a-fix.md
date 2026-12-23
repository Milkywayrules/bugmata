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
  Open --> Closed: a QA member gives a reason
```

QA has three answers on the confirm screen:

| Answer | What QA adds | What follows |
| --- | --- | --- |
| **Fixed** | Nothing | The report is confirmed |
| **Still broken** | One line on what they saw. A new capture is offered and can be skipped | The report opens again |
| **Cannot check** | One line on why, such as no working build | The report opens again. It does not count as a failed attempt |

## Rules

- **Every handover is a numbered attempt** with its fixer, commit or pull request, place to test, note, captures and verdict. Attempts are never overwritten, and the next fixer sees them first.
- **"Before" and "after" each hold one of three things:** a capture from the extension, attached image or video files, or a reason why there is none. An AI in the cloud cannot run the extension, but it can make files. The confirm screen says which of the three it shows.
- **The original capture never changes.** QA always compares with what they first saw. A new capture is added beside it.
- **Nobody is assigned after a rejection.** The previous fixer is suggested, and anyone can take the report.
- **Something else broke?** QA confirms the original bug and starts a new report that links to it. One report stays one bug.
- **After three "still broken" answers, a person starts each further attempt** in the web app, whoever then does the fixing. This stops an AI from going round in circles.
- **The reporter is asked first.** Another QA member may answer when the reporter is away, and the report shows who did.
- **A fixer never closes a report.** They hand it back with a reason, and a QA member closes it as "not a bug", "duplicate" or "won't fix".

## Why

- A rejection without a reason sends the fixer back to guessing. One line is cheap for QA.
- A forced new capture would make QA avoid the button.
- The [research](../research/rivals-and-positioning/deep-research-brief.md#is-the-problem-real) found a developer who went through 13 rounds of "fixed" for one bug. Three is our judgment, not a measured number.

## What we rejected

- **Sending it straight back to the same fixer.** An AI session may be over, so the report would look active while nobody works on it.
- **A new report for each rejection.** The history would be scattered.

## What would make us reopen this

QA skips the new capture most of the time and fixers ask for it, or the limit of three gets in the way of fixes that would have worked.
