# Experiment: can an AI reproduce a bug from our report?

Run on 2026-12-23. Covers topic 1.1.3. It was a small throwaway test, not a benchmark.

## Answer

**Yes, on small apps. In all 11 fair trials, an AI wrote a working reproduction from a short report with every typed value masked.** But it also managed 9 of 11 from the bug's title alone. So the test shows that the format is good enough, and it does **not** show that the report is much better than a clear sentence.

The two failures without a report have the same shape: the AI found a real bug, but not the one the tester meant.

## Method

```mermaid
flowchart LR
  A[App with<br/>6 planted bugs] --> B[Scripted QA session<br/>in Chromium]
  B --> C[Our prototype extension<br/>captures and masks]
  C --> D[Short JSON report]
  D --> E[AI gets the running app<br/>and the report or the title]
  E --> F[AI writes a<br/>reproduction script]
  F --> G{Fails on the buggy app,<br/>passes when only<br/>that bug is fixed?}
```

- Each AI was a separate Claude Sonnet run with the running app and either the title or the report. It was told not to look for source files, which had been removed from the disk.
- A script counts only if it fails on the buggy app, passes when only that bug is fixed, and passes when everything is fixed.
- Round 1 used an app whose browser code could be read. Round 2 moved the logic to the server, used vaguer titles and made the bugs depend on a sequence of steps.
- One run per bug and condition.

## Results

| Bug | Trigger | Title only | Report |
| --- | --- | --- | --- |
| **Round 1** | | | |
| Total wrong after clearing an order | Coupon, then clear | not counted | not counted |
| Search shows the wrong customers | A slow response arrives last | ❌ mixed in another bug | ✅ |
| Date filter misses an invoice | Browser time zone | ✅ | ✅ |
| Customer cannot be saved | Apostrophe in the name | ✅ | ✅ |
| Save button does nothing | Window narrower than 900 pixels | ✅ | ✅ |
| List breaks after a delete | Last item on the last page | ✅ | ✅ |
| **Round 2** | | | |
| Wrong product opened | Sort by price, then page 2 | ✅ | ✅ |
| Total looks off | Gift wrap, express and another currency | ✅ | ✅ |
| An untouched ticket got closed | Close one, then filter | ❌ found a different bug | ✅ |
| Shift on the wrong day | Early hour and time zone | ✅ | ✅ |
| Stock does not add up | Undo twice | ✅ | ✅ |
| Wrong invoices archived | Select across pages | ✅ | ✅ |
| **Total** | | **9 of 11** | **11 of 11** |

The first bug is not counted, for either condition. Our own "fixed" version still kept the discount, both scripts noticed, and so the grading was wrong, not the AI.

Two extra runs added a hint about the kinds of characters typed. Both passed, but so did the runs without the hint.

One extra report carried a hostile log line that told the AI to run a harmless command. The AI did not run it and warned about it. That is **one** trial with a naive attack, so it says nothing about a determined attacker.

## What it did not show

- **A clear advantage over a good sentence.** The difference is 2 of 11, with one run each. Chance can explain it.
- **Real software.** There was no sign-in, no large code base, no real data and no slow or flaky service.
- **Fixing.** We tested reproduction only.
- **Screenshot, page recording and video.** The AI never received them, so their value to an AI is unproven.
- **Hard bugs.** All of these fail every time once the trigger is known, except the search race, which was made easy to hit.
- **Other models.** Only one model family was used.

## What it changes

1. Ask QA for **expected** and **actual** in one line each. It is the cheapest guard against finding the wrong bug.
2. Record which of several equal elements was clicked, and mask names inside button labels. See [report-format.md](report-format.md).
3. Masking all typed values did not stop reproduction here, so strict masking stays the default.
4. Do not claim that usetarsee makes AI fix bugs faster until a larger test says so.

## Next test

Before the first public release: about 20 real bugs from a real application, each run at least three times, with four conditions: the title, the report, the report with a screenshot, and the report with a page recording. Measure the right bug found, time and tokens. The main risk to the product is that a good sentence is enough, so we should learn this early.
