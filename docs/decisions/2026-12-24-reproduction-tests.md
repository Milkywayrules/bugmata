# usetarsee drafts the reproduction test, and the fixer finishes and runs it

- Status: accepted
- Decided by: captain, within [the first release](2026-12-23-position-and-first-release.md)

A reproduction test fails while the bug exists and passes once it is fixed. In release 1 it goes like this:

```mermaid
flowchart LR
  R[Report] -->|usetarsee, no AI| D[Draft of a<br/>Playwright test]
  D -->|engineer or their AI| F[Finished test]
  F -->|their own copy<br/>of the app| C{Fails every time<br/>without the fix, passes<br/>every time with it?}
  C -- yes --> H[Named in the handover]
  C -- no --> F
  H --> Q[QA compares<br/>and decides]
```

| Who | Does what |
| --- | --- |
| usetarsee | Turns the recorded steps into code, with the same window size, time zone and language. The same report always gives the same draft |
| The engineer or their AI | Fills in what is hidden, adds the sign-in, test data and the final check, and runs the test |
| QA | Sees what the test checks and how often it ran, next to their own recording, and decides whether it is the same bug |

## Rules

- **The draft always stops at what it does not know.** Each hidden value, missing step and the final check is a `fillIn("...")` that ends the test with a message. So an unfinished draft can never pass, and a hidden value is never needed silently.
- **Fill in test data, never the real value.**
- **Text from a report enters the code only as a quoted text or a marked comment**, so that a page cannot write code into the test.
- **The draft names no site to run on.** It leaves out the site from the report, which can be production, and asks for the address of your own copy.
- **We never run a test**, neither on our server nor in the CLI.
- **A handover names a test only when it failed in every run without the fix and passed in every run with it**, at least three times each. For any other result, the fixer writes in the note what happened. The numbers are the fixer's claim, and the web app says so.
- **A test never confirms a fix.** It can fail and pass for a bug that QA did not mean.

## Why

- In [our test with 20 real bugs](../research/twenty-bug-test/deep-research-brief.md), an AI wrote a correct test from 19 of 20 recordings of our extension, and from all 20 good written reports. So the draft saves copying and mistakes. It is not proof that a recording beats a good report, and we don't say so.
- In the same test, a title alone missed five bugs. Four of those tests, and the one missed test from a recording, failed before the fix but were about another bug. Only a run on the fixed build and a look by QA show that.
- Making the draft costs nothing, and no report goes to an AI service on our side.

## What we rejected

- **An AI on our server that writes the test:** it costs money for each report and sends reports to another company.
- **Running tests for the fixer:** we would need their app, their secrets and a safe place for their code.
- **Instructions for the AI alone, without a draft:** an engineer who works without an AI would get nothing.
- **Other test tools:** Playwright alone covers the first users. An AI can translate the draft.

## What would make us reopen this

- Fixers throw the draft away and start from an empty file.
- Teams ask for another test tool.
- QA trusts the line about the test and stops looking at the fix.
