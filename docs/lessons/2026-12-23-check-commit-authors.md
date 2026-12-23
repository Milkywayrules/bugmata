# Check who a commit names, not only what it says

- Status: covered by `scripts/check.sh`
- Seen: 1

## What happened

We checked files and commit messages for private details, but nobody looked at the author of each commit.

## Why

A merge on GitHub takes its author from the account, so the author never appears in the change that we review.

## What prevents it

`scripts/check.sh` fails when a commit has an author address that is not a no-reply address. It does not print the address, because our CI logs are public. The accounts we use hide their email in GitHub's settings.

It has limits. It runs after a push, when the address is already public, so run it before you push. It does not look at names or at addresses inside messages.

## When the check fails

1. Copy your no-reply address from the email page in GitHub's settings, and turn on the option that keeps your address private.
2. Set it in the clone: `git config user.email "<your no-reply address>"`.
3. Correct your last commit: `git commit --amend --reset-author --no-edit`. For older commits on your own branch, use `git rebase <base> --exec "git commit --amend --reset-author --no-edit"`.
