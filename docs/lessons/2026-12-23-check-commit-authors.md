# Check who a commit names, not only what it says

- Status: covered by `scripts/check.sh`
- Seen: 1

## What happened

We checked files and commit messages for private details, but nobody looked at the author of each commit.

## Why

A merge on GitHub takes its author from the account, so the author never appears in the change that we review.

## What prevents it

`scripts/check.sh` fails when a commit has an author address that is not a no-reply address. It does not print the address, because our CI logs are public. The accounts we use hide their email in GitHub's settings.
