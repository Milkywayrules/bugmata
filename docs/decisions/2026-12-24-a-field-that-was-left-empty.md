# A report says when someone left a text field empty

- Status: accepted
- Decided by: captain

A typing step gets the mark `left_empty` when the field was empty after the last change by the person. It never says what was in the field before.

It adds to [keys and chosen options](2026-12-24-keys-and-chosen-options.md), where Backspace and Delete are a part of typing.

## Limits

- **Never for a password, one-time code or card field,** and never for a control with a hidden choice.
- **A missing mark says nothing.** The field can still have text, or be one of those.
- **Only what the person did counts.** When the page empties a field, such as after sending a message, there is no mark.

## Why

When we recorded the 20 bugs of our test again, one report still missed its cause. Someone had typed a filter and deleted all of it, and the empty field was the bug. The report only said that they had typed.

An empty field gives away no text. The number of key presses is in the report already.

## What we rejected

- **A step for each Backspace:** the number of steps would say how much was corrected, and long texts would fill the report.
- **The length of the text:** it helps to guess a short private value.

## What would make us reopen this

A bug that depends on a part of the text being deleted.
