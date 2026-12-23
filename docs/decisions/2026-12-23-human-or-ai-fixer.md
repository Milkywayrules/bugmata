# A report can be fixed by a human engineer or an AI

- Status: accepted
- Decided by: owner

Whoever fixes a report does the same three things: accept it, fix the bug, and hand it back to QA to confirm. A human engineer and an AI agent are equal in this, and either can do any report.

This changes the loop in the [founding decisions](2026-12-23-founding-decisions.md#product), which named only AI as the fixer.

## What follows from it (the captain's reading)

- Every step that an AI can take through the CLI also has a place in the web app, and the other way round.
- A report must read well for a person and for a machine. Neither view is an afterthought.
- The states of a report do not depend on who is fixing it.
- "AI can act on it" stays a strength of the product, but not a requirement for using it.

## What we rejected

An AI-only loop. It would leave out engineers who fix bugs themselves.

## What would make us reopen this

QA teams that use only one kind of fixer, so that supporting both costs more than it gives.
