# The crew merges its own reviewed work

- Status: accepted
- Decided by: owner

From now on the crew merges its own pull requests into `main` without asking the owner each time.

## Limits

A pull request may be merged when all of this is true:

- A crew member who did not write it has reviewed it, and no blocking finding is left. A risky change has both the code review and the security review.
- All checks pass.
- It does nothing that goes to the owner first: spending, publishing under the owner's name, a change of product direction, legal matters, deleting data and production releases. The [founding decisions](2026-12-23-founding-decisions.md#who-decides-what) hold that list.

This covers our own work only. A pull request from outside waits, as the [operating model](../research/crew-and-workflow/operating-model.md#complex-cases) says.

## Why

The owner does not want to handle pull requests and sees results instead. A merge can be undone with a new change. The cost is that the owner does not see each change before it is public.

## What we rejected

Asking the owner before each merge.

## What would make us reopen this

A merged change that harms users, exposes something private or breaks one of the limits above.
