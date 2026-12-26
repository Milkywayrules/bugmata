# The pull request is the record of work

- Status: accepted
- Decided by: owner

Each piece of work has one pull request, and everything about it stands there: a short "Done when" list, what changed, how it was checked and who reviewed it. The list is written before the work begins. The reviewer reads it first and the rest of the description last.

The weekly update proposals of Dependabot have no list: there, the reviewer reads what changed in the packages.

An issue is only for a bug or an idea that waits. A retrospective runs after each release, after each P0 and when the owner asks, instead of every week.

This changes two parts of [the workflow from 23 December](2026-12-23-crew-and-workflow.md). Everything else there stays.

## Why

The written process said that issues hold the work. In the first days we made one issue and 78 merged pull requests, so reviewers were told to read acceptance checks in an issue that did not exist. Rules that nobody follows teach the crew to ignore rules.

## What we rejected

- **An issue for each task:** the same text in two places, for work that is often merged within the hour.
- **No list at all:** a reviewer could then only judge what was built, and not what was asked.

## What would make us reopen this

- Several people take work from one list, so tasks have to be visible before anyone starts.
- Outside contributors ask what they could work on.
