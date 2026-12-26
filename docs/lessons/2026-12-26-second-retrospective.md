# Second retrospective: code, hosting and two renames

This covers the 68 pull requests merged since [the first one](2026-12-23-first-retrospective.md), up to [#86](https://github.com/Milkywayrules/bugmata/pull/86). It rests on git history, the texts of the pull requests, the results of CI and our docs. What was said in the threads was not read, so a missing record here does not prove that something was not done.

## The six questions from last time

| Question | Answer |
| --- | --- |
| Did `git diff origin/main` work in every new clone? | No failure is recorded, and `scripts/setup.sh` fetches `main`. We keep no record of each clone, so "every" is unknown |
| Did a reviewer read each edit made after the last round? | Unknown. #21 says so. #79 changed a text after its review and names no reader. Of the 55 numbered after #30, which made reviews a condition for merging, 36 do not mention one |
| Did someone look at the README diagram on GitHub? | No record. #21 left it open, and the diagram is still there |
| Did the new role steps help? | Unknown. No text names a role step, so none was removed |
| Are both product questions decided? | Yes: [a rejected fix](../decisions/2026-12-23-when-qa-rejects-a-fix.md) and [what a capture contains](../decisions/2026-12-23-what-a-capture-contains.md) |
| What broke on the first task with code? | Reviews stopped both first ones, #23 and #27, before the merge. `main` itself first broke when #35 and #36 merged a minute apart: the new sign-in rule failed the new extension tests. #41 repaired it |

## What we saw

- **Code:** `ci` failed 8 times on `main`, always in the browser tests and all between 23:17 on 23 December and 03:41 the next day (UTC). Some causes were in the tests (#52, #53). One was [a real leak in the video](2026-12-24-a-rare-failure-was-a-real-leak.md). So looking for the cause paid off, and running again until it passed would have hidden it.
- **Real use found what tests did not:** recording 20 old bugs with the real extension (#67) showed lost typing and keys left out without a word. #68, #71 and #76 fixed that.
- **Hosting:** the test with stand-ins (#43) checked sign-in, backup, restore and alerts before a server existed. It could not show that two names for keys were easy to mix up. The owner met that during the first setup, and #85 gave all settings [one pattern](../decisions/2026-12-25-names-of-settings.md).
- **Renames:** we took the second name before anyone had searched the trademark registers, and its decision said so. A conflict turned up a day later, and #78 changed 206 files and edited merged migrations. That was safe only because nothing was deployed.
- **Process:** we wrote one issue, and the four milestones hold none. The work was in pull requests all along.

## What changes

| Item | Home | What changed |
| --- | --- | --- |
| Reviewers were sent to issues that did not exist | Decision, roles, template | [The pull request is the record](../decisions/2026-12-26-the-pull-request-is-the-record.md), with a "Done when" list |
| Nobody can see who read the final commit | Template | It asks for it |
| Two lessons about proposals had no lasting home | Crew role | Step 5 of the captain |
| A name was used before its registers were searched | None | Nothing. A new name is rare, and the lesson stands here |
| A skill for steps that only the owner can do | None | Dropped. The owner's questions were short and quick to answer, so it would be too much |
| Does all knowledge become a skill or a file? | `AGENTS.md`, [skills](../skills.md) | No. Some things are better as an artifact, and the crew picks the form |

## What we check next time

1. Does each pull request have a "Done when" list from before the work, and name who read the final commit? If not, it moves up to a check.
2. Did two changes that passed alone break `main` together again? If so, a branch has to be up to date before it merges.
3. Did someone look at the README diagram on GitHub?
4. What did the owner's first setup of a server and the QA team's first use show?
