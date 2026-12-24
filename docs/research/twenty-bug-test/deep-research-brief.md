# Twenty real bugs: does our recording help an AI reproduce them?

- Question: can an AI turn a recorded bug into a test that fails on the broken build and passes on the fixed one, and is the recording better than a sentence?
- Depth: 20 real bugs from five open source web apps, 60 attempts, 20 graded runs for each test that passed
- Date: 2026-12-24
- Status: research. It measures the rule in [the first release decision](../../decisions/2026-12-23-position-and-first-release.md#a-test-comes-first). It does not change a decision by itself.
- Data: [results.csv](results.csv). Sources: [source-ledger.yaml](source-ledger.yaml)

## answer

**Yes. From our recording, the AI wrote a correct test for 20 of 20 real bugs.** The decision asked for 14 or more, so reproduction tests stay in release 1 as the core of the product. One caution: our prototype recorder caught [more than release 1 plans to](#what-it-does-not-show).

**But the bug's title alone was enough for 15 of 20, and a well written report did as well as the recording (20 of 20).** So the recording does not beat a good report. It replaces one: the tester types a title, and the recording supplies the rest.

| What the AI got | Correct tests | Median time | Median tokens |
| --- | --- | --- | --- |
| Title only | 15 of 20 | 270 s | 86,000 |
| Title and written report: steps, expected, actual | 20 of 20 | 214 s | 80,000 |
| Title and our recording | 20 of 20 | 192 s | 80,000 |

With one attempt per bug, a difference of five bugs can still be chance (exact McNemar test, p = 0.06, or 0.13 with the looser rule described below). The times are rough, because many attempts ran at once and one took 31 minutes. Together with the [earlier small test](../stack-security-hosting/ai-reproduction-experiment.md), which gave 9 and 11 of 11, it points the same way twice.

## reasoning

### What went wrong without the recording

In all five misses, the AI said "reproduced". In one, the recurring rent task, it found the right bug but wrote a test that sometimes stopped with "could not tell", also when it ran alone. By our rule that is a miss, but with a looser rule the title gets 16. The other four tests failed on the broken build, but they were about **a different problem** and kept failing after the real fix:

| Title | What the tester meant | What the AI tested instead |
| --- | --- | --- |
| Payee gets cleared | Pressing Tab in the payee list | Deleting the lines of a split transaction |
| CSV import skips a task | A backslash before a closing quote | A task whose title is "0" |
| New tag disappears | Pressing Escape in the colour picker | Adding a tag again that was hidden and deleted |
| Memo visibility went back to private | Saving from a second tab | Reopening an unsaved draft |

This is the useful result. A vague title does not stop the AI. It sends the AI to the wrong bug, and a team could then fix the wrong thing and see a green test. The AI did warn in all four of those reports that it had guessed the match. In the CSV case it even named the real bug as the other candidate. But it gave the same warning in several attempts that were right, so the warning alone does not tell them apart.

### Where a title was enough

Most titles named the place and the symptom, such as "Can't remove the end date". With a running app to try things on, the AI found the rest itself. That includes both bugs that need a slow connection.

### Results per bug

"Login" means that the bug is behind a sign-in. ✅* passed when run alone, after a false failure on a busy machine.

| Bug | App | Login | Title | Written report | Recording |
| --- | --- | --- | --- | --- | --- |
| Searching for a negative amount finds nothing (`a-neg`) [S1] | Actual | No | ✅ | ✅ | ✅* |
| Payee gets cleared (`a-tab`) [S2] | Actual | No | ❌ | ✅ | ✅ |
| New tag disappears (`a-tag`) [S3] | Actual | No | ❌ | ✅ | ✅ |
| Error 500 on the add feed page (`f-badurl`) [S20] | FreshRSS | Yes | ✅ | ✅ | ✅ |
| Error when deleting feeds with errors (`f-empty`) [S19] | FreshRSS | Yes | ✅ | ✅ | ✅ |
| Search for `"#security"` shows the wrong articles (`f-hash`) [S18] | FreshRSS | Yes | ✅ | ✅ | ✅ |
| Same articles keep repeating (`f-title`) [S17] | FreshRSS | Yes | ✅ | ✅ | ✅ |
| Task limit is gone in a new project (`k-copy`) [S7] | Kanboard | Yes | ✅ | ✅ | ✅ |
| CSV import skips a task (`k-csv`) [S5] | Kanboard | Yes | ❌ | ✅ | ✅ |
| Column shows 4/3 although the swimlane is not over its limit (`k-limit`) [S4] | Kanboard | Yes | ✅ | ✅ | ✅ |
| Recurring rent task moves to the wrong date (`k-recur`) [S6] | Kanboard | Yes | ❌ | ✅ | ✅ |
| Calendar only shows one memo per day (`m-cal`) [S11] | Memos | Yes | ✅ | ✅ | ✅ |
| Cancelled instance name is still there (`m-dialog`) [S8] | Memos | Yes | ✅ | ✅ | ✅ |
| Link memo search shows memos that don't match (`m-link`) [S9] | Memos | Yes | ✅ | ✅ | ✅ |
| Memo visibility went back to private (`m-tabs`) [S10] | Memos | Yes | ❌ | ✅ | ✅ |
| Suggestions stay open in an empty filter (`v-auto`) [S16] | Vikunja | Yes | ✅ | ✅ | ✅ |
| Can't remove the end date (`v-end`) [S12] | Vikunja | Yes | ✅ | ✅ | ✅ |
| Kanban search is ignored after opening a task (`v-modal`) [S15] | Vikunja | Yes | ✅ | ✅ | ✅ |
| Task title goes back to the old one (`v-race`) [S14] | Vikunja | Yes | ✅ | ✅ | ✅ |
| Sorting is lost when I click the project again (`v-sort`) [S13] | Vikunja | Yes | ✅ | ✅ | ✅ |
| **Total** | | | **15** | **20** | **20** |

## method

```mermaid
flowchart LR
  A[Real fix in an<br/>open source app] --> B[Build just before<br/>and just after the fix]
  B --> C[Scripted QA session<br/>on the broken build]
  C --> D[Recording, masked]
  D --> E[AI gets the broken app<br/>and one kind of report]
  E --> F[AI writes a test]
  F --> G{10 of 10 fail on broken,<br/>10 of 10 pass on fixed?}
```

- **Bugs:** 20 fixes made between 2026-11-18 and 2026-12-23 in Actual, FreshRSS, Kanboard, Memos and Vikunja. We picked recent fixes so that the model is unlikely to remember them, but we could not check that. The fix commits are in the [source ledger](source-ledger.yaml).
- **Builds:** the broken build is the commit just before the fix, and the fixed build is the fix itself. So a test counts as correct when the fix changes its result, even if its steps differ from the tester's.
- **Attempts:** 60 separate runs of Claude Sonnet, one per bug and kind of report, with the same instructions. Each saw only the running broken app and its report. We read the log of every action afterwards and found no attempt that looked at source code, the web or another attempt.
- **Recording:** made with a prototype recorder, not the usetarsee extension. It holds steps, element names, requests, console messages, page text changes and one final screenshot. It included the title, but not the expected and actual result. Typed values, query values and request bodies were masked in the steps and requests, but options chosen in a dropdown were not. Some typed values were still readable in the screenshot, the page text, an element name or a console message.
- **Grading:** a fresh copy of the app before every run. A first wrong result ended the grading of that test. Bugs that depend on timing ran one at a time. The others ran three at a time, and every failure there was graded again from zero, alone.
- **Safety:** all apps ran in containers without internet access. Nothing was posted to their projects, and no code of theirs is in this repository.

## what it does not show

- **The recording was richer than a release 1 capture.** It held at least four things that [the capture we decided on](../../decisions/2026-12-23-what-a-capture-contains.md) leaves out:
  - all text that appeared or disappeared on the page
  - which key was pressed, such as Tab or Escape
  - the option chosen in a dropdown, such as "Month(s)"
  - the second tab, for the memo visibility bug

  Four of the five bugs that the title missed used at least one of the last three: the payee, the new tag, the recurring rent task and the memo. We don't know how many of the 20 would pass without this data.
- **We did not show that strict masking costs nothing.** In at least six recordings the AI could read a typed value somewhere, for example `-35` in the screenshot of the search bug. In others it had to do without.
- **We wrote the titles too.** Some are vague and some nearly explain the bug. The result for titles depends on that mix.
- **The written reports were ideal.** We wrote them knowing the bug. Reports from busy testers are often worse, so the real gap may be larger. We did not measure it.
- **The recorder was improved on these same bugs.** Three gaps turned up while recording and were fixed before the attempts began: typing in rich text editors, Backspace and Delete, and events lost when the page changes. A new set of bugs could reveal more gaps.
- **Easy bugs are over-represented.** We kept only bugs that show in the interface and happen every time under known conditions. We built and dropped four other candidates before any attempt, at least three of them because the symptom could not be reached or seen. Random or data-heavy bugs are still untested.
- **One model, one attempt per case.** Another model or another run could move a result. Our [earlier plan](../stack-security-hosting/ai-reproduction-experiment.md#next-test) asked for three runs per case and a separate test of the screenshot. We chose 20 different bugs with one run each instead.
- **Sessions were scripted.** Real testers wander, and long recordings with detours are untested.
- **Reproduction only.** We did not test fixing, and did not measure what the screenshot or the page text adds.
- **These are open source apps.** A private app with its own words and rules may make a bare title much less useful.

## what we recommend

1. Build reproduction tests into release 1, as the decision says. Repeat the 20 recordings with the real extension once it can record, and decide then whether page text should join the capture. Decide earlier about key names and chosen options: for two of these bugs, the pressed key is the whole bug.
2. Do not say that recordings beat a good bug report. Say that QA gets a report an AI can work from by typing one line.
3. Show the wrong-bug risk in the product: a test counts only after it fails before the fix and passes after it, and the confirm screen puts it beside the original capture so that QA can see whether it is the same bug.
4. Ask for the expected and actual result, but keep them optional. The recording worked without them.
5. Run tests one at a time, or allow a repeat, before calling one flaky. One of the 48 tests graded in parallel failed there and then passed all 20 runs alone.
6. Repeat with 10 to 20 bugs from a private app, with reports written by real testers. That would answer the two largest open points above.
