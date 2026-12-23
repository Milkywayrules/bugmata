# The crew merges its own reviewed work

- Status: accepted
- Decided by: owner

From now on the crew merges its own pull requests into `main` without asking the owner each time.

## Limits

A pull request may be merged when all of this is true:

- A crew member who did not write it has reviewed everything in its final commit, including edits made after the last review round.
- No blocking finding is left. The captain can settle a disputed one and writes down why.
- A [risky change](../research/crew-and-workflow/operating-model.md#review) has both the code review and the security review. That includes any change to the checks, their settings or these limits.
- All checks pass.
- It does nothing that goes to the owner first: spending, publishing under the owner's name, a change of product direction, legal matters, deleting data and production releases. The [founding decisions](2026-12-23-founding-decisions.md#who-decides-what) hold that list.

This covers our own work only. Code from an outside contributor stays outside code, whoever opens the pull request. It waits, as the [operating model](../research/crew-and-workflow/operating-model.md#complex-cases) says.

## Why

The owner does not want to handle pull requests and sees results instead. A merge can be undone with a new change, but something private stays exposed once it was public. The other cost is that the owner does not see each change first.

## What we rejected

Asking the owner before each merge.

## What would make us reopen this

A real mistake. As for every kind of action, it moves merging [back down a level](../research/crew-and-workflow/operating-model.md#growing-autonomy).
