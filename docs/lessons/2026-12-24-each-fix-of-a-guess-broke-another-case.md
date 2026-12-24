# Each fix of a rule that guesses broke another case

- Status: covered by "hides what someone picked in a calendar, and nothing in a list" in the browser tests of the [extension](../../apps/extension/README.md)
- Seen: 1

## What happened

The recorder has to guess what a calendar is, because pages do not say it. Six reviews in a row found a case that did not work, and four of those cases came from the fix before. A fix for clicks on pictures showed the place of a picked day again, and a fix for Hindi month names broke headings with an emoji. No version had been released.

## Why

Each fix was tested with the case that it was made for. The cases that worked before were in scripts of the reviewers, and not in the repository.

## What prevents it

- The test holds one list of pages with what each has to give, for calendars and for lists that only look like one. A new finding adds a line there before the fix.
- Before a review, run the whole list and not only the new line.
