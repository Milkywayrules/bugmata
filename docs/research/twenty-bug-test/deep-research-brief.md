# Twenty real bugs: does our recording help an AI reproduce them?

- Question: can an AI turn a recorded bug into a test that fails on the broken build and passes on the fixed one, and is the recording better than a sentence?
- Depth: 20 real bugs from five open source web apps, 80 attempts in two rounds, 20 graded runs for each test that passed
- Date: 2026-12-24
- Status: research. It measures the rule in [the first release decision](../../decisions/2026-12-23-position-and-first-release.md#a-test-comes-first). It does not change a decision by itself.
- Data: [results.csv](results.csv). Sources: [source-ledger.yaml](source-ledger.yaml)

## answer

**Yes. From a recording made with the real extension, the AI wrote a correct test for 19 of 20 real bugs.** The decision asked for 14 or more, so reproduction tests stay in release 1 as the core of the product.

**But the bug's title alone was enough for 15 of 20, and a well written report reached 20 of 20.** So the recording does not beat a good report. It replaces one: the tester types a few words, and the recording supplies the rest.

| What the AI got | Round | Correct tests | Median time | Median tokens |
| --- | --- | --- | --- | --- |
| Title only | 1 | 15 of 20 | 270 s | 86,000 |
| Title and written report: steps, expected, actual | 1 | 20 of 20 | 214 s | 80,000 |
| Title and a recording from our prototype | 1 | 20 of 20 | 192 s | 80,000 |
| **Title and a recording from the real extension** | 2 | **19 of 20** | 158 s | 84,000 |

The one miss has a clear cause: [the recording left out the two key presses that trigger the bug](#the-one-miss-of-the-real-extension), and nothing in it said so. Three other recordings [lost typing or deleting without a word](#three-recordings-lost-typing-or-deleting), but the AI got those right.

With one attempt per bug, small differences can be chance. Four bugs separate the title from the real extension (exact McNemar test, p = 0.13), and one bug separates the extension from the prototype and the written report. The times are rough, because many attempts ran at once, and fewer did in round 2. Together with the [earlier small test](../stack-security-hosting/ai-reproduction-experiment.md), which gave 9 and 11 of 11, the results point the same way. The two rounds share the same bugs, so they are not independent proof.

## reasoning

### The one miss of the real extension

The bug is "Payee gets cleared". The tester opened the payee list, pressed the down arrow twice, and pressed Tab. The app should have kept the highlighted payee, but it emptied the field.

The extension [leaves out keys that move through a hidden choice](../../decisions/2026-12-24-keys-and-chosen-options.md), because their number could give the choice away. So the report showed a click, then Tab, then Escape. The AI followed exactly that, found another way to empty the payee with the same keys, and wrote a test for it. That test still fails after the real fix: in 7 of 8 runs on the fixed build it reported the bug, and once it could not tell. The prototype had named the arrow keys, and there the AI got it right.

The rule itself protects people, so we don't suggest dropping it. The problem is that the report was silent: its list of missing data names typed values and page text, but not left out keys. A line such as "keys were pressed here that we don't show", without their names or number, would tell the AI and the engineer that a step is missing. We have not tested whether that is enough.

### Three recordings lost typing or deleting

The extension should record typing as one step with the text hidden. In three recordings it missed something, and the report did not say so:

| Bug | What the tester did | What the report shows |
| --- | --- | --- |
| Memo visibility went back to private (`m-tabs`) | Typed in the memo editor | No typing step |
| Link memo search shows memos that don't match (`m-link`) | Typed in the memo editor, then in the search field | Only the typing in the search field |
| Suggestions stay open in an empty filter (`v-auto`) | Typed a filter, selected all, and deleted it | Only the typing. The deleting triggers the bug |

The AI still wrote a correct test for all three. That is luck we should not count on. All three happened in rich text editors. The cause: these editors handle some keys themselves, so the browser never reports the change to the extension. This was [fixed later](#the-gaps-after-the-fix). The prototype had the same kind of gap before we fixed it.

### The gaps after the fix

The extension was changed the same day, in its handling of rich text editors and in [its rules for keys](../../decisions/2026-12-24-keys-and-chosen-options.md). We then recorded ten of the 20 bugs again in the real apps, with the extension at commit `5955a90`, and compared the steps:

- **Payee gets cleared:** one step now says that keys were pressed in the payee field, without their names or number.
- **Both memo bugs:** the typing in the memo editor is there.
- **Task title goes back to the old one (`v-race`):** the End key, which was also missing before, has its name.
- **Suggestions stay open in an empty filter:** the steps still did not say that the field ended up empty, and that is what triggers the bug. After one more change we recorded it again, at commit `25424b9`. The typing step now says that the field was left empty. Four other bugs, where the text stays in the field, did not get this mark.
- **The other five** have the same steps as before, and nothing we looked for is missing.

Selecting all still leaves no step. The report then shows only that the field was left empty, not how.

This only compares steps. No AI wrote tests from these new recordings, so the result stays 19 of 20.

### What the real extension could do without

Compared with the prototype, the recordings in round 2 had no page text, no chosen dropdown options, no arrow keys in lists, and only one tab. They also missed the typing named above. The AI still got these right:

- **The recurring rent task**, with three hidden dropdown choices and a hidden number. The AI worked out the dates from the screenshot.
- **The memo with two tabs.** The recording says that a second tab opened, but not what happened in it, and it misses the typing in the first tab. The AI worked out the rest.
- **The new tag**, because Escape is in the recording.
- **The CSV import.** The file is not in the report. The AI found the backslash by trying files, with help from the screenshot, and said that it was a guess.

So we see no reason to add page text to the capture for these bugs. The screenshot helped in several of them, because it can show what the steps hide. We did not measure how much.

### What went wrong without the recording

In all five misses of the title, the AI said "reproduced". In one, the recurring rent task, it found the right bug but wrote a test that sometimes stopped with "could not tell", also when it ran alone. By our rule that is a miss, but with a looser rule the title gets 16. The other four tests failed on the broken build, but they were about **a different problem** and kept failing after the real fix:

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

| Bug | App | Login | Title | Written report | Prototype | Real extension |
| --- | --- | --- | --- | --- | --- | --- |
| Searching for a negative amount finds nothing (`a-neg`) [S1] | Actual | No | ✅ | ✅ | ✅* | ✅ |
| Payee gets cleared (`a-tab`) [S2] | Actual | No | ❌ | ✅ | ✅ | ❌ |
| New tag disappears (`a-tag`) [S3] | Actual | No | ❌ | ✅ | ✅ | ✅ |
| Error 500 on the add feed page (`f-badurl`) [S20] | FreshRSS | Yes | ✅ | ✅ | ✅ | ✅ |
| Error when deleting feeds with errors (`f-empty`) [S19] | FreshRSS | Yes | ✅ | ✅ | ✅ | ✅ |
| Search for `"#security"` shows the wrong articles (`f-hash`) [S18] | FreshRSS | Yes | ✅ | ✅ | ✅ | ✅ |
| Same articles keep repeating (`f-title`) [S17] | FreshRSS | Yes | ✅ | ✅ | ✅ | ✅ |
| Task limit is gone in a new project (`k-copy`) [S7] | Kanboard | Yes | ✅ | ✅ | ✅ | ✅ |
| CSV import skips a task (`k-csv`) [S5] | Kanboard | Yes | ❌ | ✅ | ✅ | ✅ |
| Column shows 4/3 although the swimlane is not over its limit (`k-limit`) [S4] | Kanboard | Yes | ✅ | ✅ | ✅ | ✅ |
| Recurring rent task moves to the wrong date (`k-recur`) [S6] | Kanboard | Yes | ❌ | ✅ | ✅ | ✅ |
| Calendar only shows one memo per day (`m-cal`) [S11] | Memos | Yes | ✅ | ✅ | ✅ | ✅ |
| Cancelled instance name is still there (`m-dialog`) [S8] | Memos | Yes | ✅ | ✅ | ✅ | ✅ |
| Link memo search shows memos that don't match (`m-link`) [S9] | Memos | Yes | ✅ | ✅ | ✅ | ✅ |
| Memo visibility went back to private (`m-tabs`) [S10] | Memos | Yes | ❌ | ✅ | ✅ | ✅ |
| Suggestions stay open in an empty filter (`v-auto`) [S16] | Vikunja | Yes | ✅ | ✅ | ✅ | ✅ |
| Can't remove the end date (`v-end`) [S12] | Vikunja | Yes | ✅ | ✅ | ✅ | ✅ |
| Kanban search is ignored after opening a task (`v-modal`) [S15] | Vikunja | Yes | ✅ | ✅ | ✅ | ✅ |
| Task title goes back to the old one (`v-race`) [S14] | Vikunja | Yes | ✅ | ✅ | ✅ | ✅ |
| Sorting is lost when I click the project again (`v-sort`) [S13] | Vikunja | Yes | ✅ | ✅ | ✅ | ✅ |
| **Total** | | | **15** | **20** | **20** | **19** |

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
- **Attempts:** 80 separate runs of Claude Sonnet, one per bug and kind of report, with the same instructions. Round 1 was 60 runs, and round 2 was 20 runs with recordings from the real extension. Each saw only the running broken app and its report. We checked the log of every action afterwards and found no attempt that looked at source code, the web or another attempt.
- **Real extension (round 2):** the extension as it was on the main branch at commit `77be4a6`, connected to a real copy of our API. The same scripted sessions ran again, but with dropdown options chosen by keyboard, because the extension ignores choices made by a script. Record and Stop were pressed in the real popup, and the report was sent from the check screen. The AI got the report as our command line tool prints it, plus the screenshot taken at Stop. There was no video, no dropdown option was revealed, and nothing in the screenshots was hidden. The extension asks for the expected and actual result, but we removed both so that the AI had only a title and a recording, as in round 1. It did not get the test draft that our tool can make.
- **Prototype (round 1):** made with a prototype recorder. It holds steps, element names, requests, console messages, page text changes and one final screenshot. It included the title, but not the expected and actual result. Typed values, query values and request bodies were masked in the steps and requests, but options chosen in a dropdown were not. Some typed values were still readable in the screenshot, the page text, an element name or a console message.
- **Grading:** a fresh copy of the app before every run. A first wrong result ended the grading of that test. Bugs that depend on timing ran one at a time. The others ran three at a time, and every failure there was graded again from zero, alone.
- **Safety:** all apps ran in containers without internet access. Nothing was posted to their projects, and no code of theirs is in this repository.

## what it does not show

These points hold for both rounds, unless they name one:

- **Round 2 used the same bugs.** That keeps the numbers comparable. But the rules for keys and chosen options were [written after round 1](../../decisions/2026-12-24-keys-and-chosen-options.md), with these bugs in mind. New bugs could show other gaps.
- **Round 2 did not test every part of the extension.** Video, revealed options, blurred screenshots, Firefox and the test draft are untested here.
- **The prototype recording was richer than a release 1 capture.** It held all page text, arrow keys in lists, chosen dropdown options and the second tab. That is why we repeated the test with the real extension.
- **We did not show that strict masking costs nothing.** In both rounds the screenshot could still show typed values. A tester who blurs them removes that help. In at least six recordings of round 1 the AI could read a typed value somewhere, for example `-35` in the screenshot of the search bug. In others it had to do without.
- **We wrote the titles too.** Some are vague and some nearly explain the bug. The result for titles depends on that mix.
- **The written reports were ideal.** We wrote them knowing the bug. Reports from busy testers are often worse, so the real gap may be larger. We did not measure it.
- **The prototype was improved on these same bugs.** Three gaps turned up while recording and were fixed before the attempts began: typing in rich text editors, Backspace and Delete, and events lost when the page changes. The real extension had [gaps of the first two kinds](#three-recordings-lost-typing-or-deleting) in round 2, and [the ones we found are fixed](#the-gaps-after-the-fix). A new set of bugs could reveal more.
- **Easy bugs are over-represented.** We kept only bugs that show in the interface and happen every time under known conditions. We built and dropped four other candidates before any attempt, at least three of them because the symptom could not be reached or seen. Random or data-heavy bugs are still untested.
- **One model, one attempt per case.** Another model or another run could move a result. Our [earlier plan](../stack-security-hosting/ai-reproduction-experiment.md#next-test) asked for three runs per case and a separate test of the screenshot. We chose 20 different bugs with one run each instead.
- **Sessions were scripted.** Real testers wander, and long recordings with detours are untested.
- **Reproduction only.** We did not test fixing, and did not measure what the screenshot or the page text adds.
- **These are open source apps.** A private app with its own words and rules may make a bare title much less useful.

## what we recommend

1. Keep reproduction tests as the core of release 1, as the decision says. The real extension passes the rule.
2. Do not say that recordings beat a good bug report. Say that QA gets a report an AI can work from by typing one line.
3. Show the wrong-bug risk in the product: a test counts only after it fails before the fix and passes after it, and the confirm screen puts it beside the original capture so that QA can see whether it is the same bug.
4. Leave page text out of the capture. The gaps in typing and keys that we found [are fixed](#the-gaps-after-the-fix), except that selecting all still leaves no step.
5. Run tests one at a time, or allow a repeat, before calling one flaky. In round 1, one of the 48 tests graded in parallel failed there and then passed all 20 runs alone.
6. Repeat with 10 to 20 bugs from a private app, with reports written by real testers. That would answer the two largest open points above.
