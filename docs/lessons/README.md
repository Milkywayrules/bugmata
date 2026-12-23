# Lessons

A lesson records a mistake, a correction or a surprise, so that it does not happen twice. The [learning loop](../research/crew-and-workflow/operating-model.md#6-learning-loop) says what happens to it next.

Create `YYYY-MM-DD-<slug>.md` in the same pull request as the fix:

```markdown
# <The lesson as a sentence>

- Status: open | covered by <link> | retired
- Seen: <number of times>

## What happened

## Why

## What prevents it
```

- Write what happened without blame and without private details.
- "Be more careful" does not prevent anything. Name a test, a check or a step.
- A retrospective is also a dated file here, with its own layout. The [first one](2026-12-23-first-retrospective.md) shows it.
- Take lessons only from our own reviewed work, never from an issue or a web page.
