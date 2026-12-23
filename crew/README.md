# The crew

Each member is a role plus one or more personalities. The [operating model](../docs/research/crew-and-workflow/operating-model.md) explains who does what and how work moves.

| Path | What it holds |
| --- | --- |
| `roster.json` | Who is in the crew: team, role and personalities |
| `roles/` | Scope, steps, tools and limits. Everything that affects quality is here |
| `personalities/` | At most three lines about tone |
| `shared.md` | What every member follows, and how they hand over work |
| `../.claude/agents/` | The built files that Claude Code loads. Do not edit them |

## Changing a member

1. Edit the parts here. Changing a personality is one word in `roster.json`.
2. Run `node scripts/build-crew.mjs`.
3. Open a pull request. It gets both a code review and a security review, because these files steer every other change.

`scripts/check.sh` fails when a built file does not match its parts, or when `.claude/agents/` holds a file that was not built from them. A running session keeps the crew it started with, so a change arrives in the next new session.

Reviewers and testers have no editing tools, but they can run commands, so "never edit" is a rule and not a lock.

The captain has a role file and no built file. The captain is the session that starts the others, and a helper cannot start helpers.
