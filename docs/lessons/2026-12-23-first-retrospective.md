# First retrospective: one README task

This covers the crew setup and the first real task, [issue 13](https://github.com/milkywayrules/userepro/issues/13) with [pull request 15](https://github.com/milkywayrules/userepro/pull/15). It was one small documentation task, so it proves little. It says nothing yet about code, staging, releases or several builders at once.

## What worked

- New sessions load all members by name.
- Fresh reviewers caught an overclaim about secrets, and ways around the check of the crew files.
- The issue held the acceptance checks and the limits.
- The second review round read only the fixes.
- Issue status can be changed through the API.

## What got in the way

| Item | Home | What changed |
| --- | --- | --- |
| `origin/main` was missing in a clone, so the diff failed | Script | `scripts/setup.sh` fetches `main`, and only prints a note when it cannot |
| Reviewer and tester steps assumed code or an app | Crew role | Both roles say what to do for a document |
| The pull request description could steer the reviewer | Crew role | Code and security reviewers read it last |
| The diagram was seen only in a substitute render, because GitHub's asset host is blocked | Crew role | The tester names what is unseen and who checks it after the merge |
| "First screen" in an acceptance check was unclear | Crew role | Product replaces loose words with something to measure |
| A sentence changed after the last review and nobody read it again | Documentation | The operating model's review section says a reviewer reads that edit before the merge |
| Roles point to a writing skill that is not merged yet | None | Nothing. The roles already say "if it exists" |
| Merges can publish the account's email | CI check, later | Nothing new. [Its lesson](2026-12-23-merges-publish-the-account-email.md) stays open until the check exists |
| No decision says what happens after QA rejects a fix (topic 1.4.5), or lists what a capture contains | Decision | Nothing. Both go to the captain |

## What we check next time

1. Did `git diff origin/main` work in every new clone?
2. Did a reviewer read each edit made after the last round? If not, the rule moves up to a check.
3. Did someone look at the README diagram on GitHub after the merge?
4. Did the new role steps help on a task by someone who did not write them? Remove those that did not.
5. Is the check for commit author addresses in place?
6. Are both open product questions decided?
7. What broke on the first task with code?
