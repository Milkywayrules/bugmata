# A merge publishes the email of the GitHub account

- Status: open
- Seen: 1

## What happened

Our rules keep the owner's name and email out of this public repository. Merges through GitHub still put both on the commits of `main`, and nobody looked at the commit authors.

## Why

GitHub uses the account's own email for a merge unless the account hides it. Our checks read files and commit messages, not authors.

## What prevents it

The account hides its email in GitHub's settings. A check should also fail when a commit on `main` has an author address other than a GitHub or Anthropic no-reply address. It can be added once the setting is on.
