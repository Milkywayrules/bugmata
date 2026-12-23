# Test what the platform can do before designing around it

- Status: open
- Seen: 1

## What happened

We planned to rely on repository hooks to prepare each session. Project threads do not run them. We also found that a crew file added during a session is not loaded, and that a helper cannot start helpers.

## Why

The features exist in Claude Code, so it was easy to assume that they work the same way in every kind of session.

## What prevents it

A design that depends on a platform feature starts with a small test in the kind of session that will use it. The proposal says for each feature whether it was tested or only documented.
