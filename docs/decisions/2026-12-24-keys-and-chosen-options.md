# A report names keys that type nothing, and a chosen option only when QA reveals it

- Status: accepted
- Decided by: captain

This changes one part of [what a capture contains](2026-12-23-what-a-capture-contains.md). Everything else there stays.

| What | In a report |
| --- | --- |
| A key that types nothing, such as Tab, Escape, Enter or an arrow | Its name, from a [fixed list](../../packages/contract/src/capture.ts) |
| Letters, digits, signs, the space bar, Backspace and Delete in a text field | One typing step until another step comes, never a step for each key |
| Any key in a password, one-time code or card field | No key step and no number of presses. A password field stays one while the page shows its text |
| Keys in a control with a hidden choice | One key step without a name for all keys that move or search the choice, and no number of presses. Together they would give the choice away. The step of a choice on the same control takes its place |
| The option chosen in a dropdown | Hidden. QA can reveal it for one step on the check screen, before anything is sent |
| A box or radio button | Its name, as before. QA sees each name on the check screen and can hide it |

## Rules for the extension

The server cannot see whether QA really revealed an option, so these rules live in the extension and need tests there.

- **A choice is one `select` step on the dropdown.** This also holds for dropdowns that a page builds itself, with the roles `combobox`, `listbox` and `option`. The step leaves out the name, place and number of the option, and the name of the dropdown leaves out its current choice.
- **Controls with a hidden choice** are dropdowns, suggestion lists under a text field, sliders, and fields for a number, date or time, with the calendar that opens from such a field. A day picked there is a choice too, so its name is left out.
- **The option stays outside the step, in memory.** A step says `[masked]` until QA reveals that option. It is deleted on submit, on discard and at the next recording.
- **QA sees exactly what is sent,** after the filter for secrets. When the filter leaves nothing, the step says `[masked]`. Hiding the name of a dropdown hides its option too.
- **One reveal covers one step.** In a list with several choices, it covers everything chosen in that step.
- **In a text field, keys that move the cursor have a name,** because its place can be the bug: arrows, Home, End, Page Up and Page Down. They have none in a field that says it opens something, such as suggestions or a calendar. In a field of one line, neither do up, down, Page Up and Page Down. There they can only pick a suggestion or change a number.
- **A report says when it leaves keys out,** with one step without a name. Otherwise a reader believes that nothing was pressed, and in our test an AI then tested another bug. This step never says which keys or how many. The browser's own dropdowns, sliders and number fields need none, because each choice there has a step already.
- **No key while an input method composes a word,** such as for Japanese. There, arrows and Enter pick what is typed.
- **A key together with Ctrl, Alt or the Command key has no name,** because plain Enter would be wrong for Ctrl+Enter.

A page can build a dropdown from plain elements without any role, or from a menu, a tree or a table. The extension cannot tell those from ordinary buttons and rows, so the option appears as the name of a click. In a text with several lines, the arrows used in such a list have a name too. QA sees it on the check screen, like every other name.

## Why

In our test with 20 real bugs, a title alone missed five. The recordings of three of those held a pressed key or a chosen option, and for two of them the pressed key was the whole bug. We do not know how many recordings would have worked without this data.

Later the same day we repeated the test with the real extension, with these rules and no revealed option: 19 of 20 worked. The [one miss](../research/twenty-bug-test/deep-research-brief.md#the-one-miss-of-the-real-extension) was a bug that needs arrow keys in a list with a hidden choice. The report did not say that keys were left out.

A chosen option can be private, such as a diagnosis, a country or the name of a customer. The extension cannot tell these from harmless ones, but QA can.

## What we rejected

- **Sending every chosen option:** private choices would leave the browser when nobody looks.
- **All keys:** together they spell what someone typed.
- **A setting that always reveals options:** people forget that it is on.

## What would make us reopen this

- QA rarely reveals an option that the fixer then has to ask for.
- A key that is not on the list turns out to matter for real bugs.
