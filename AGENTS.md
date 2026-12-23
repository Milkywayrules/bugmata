# Working in usetarsee

usetarsee captures bug reproductions that a human engineer or an AI coding agent can act on. We are in the planning phase: product code and the stack choice wait until the owner approves the proposals.

## Start of a session

Run `bash scripts/setup.sh`. It turns on the git hooks for this clone. The session hook in `.claude/settings.json` does the same in other sessions, but project threads [do not run repository hooks](https://code.claude.com/docs/en/claude-projects.md).

## Before you ask the owner anything

Read [docs/decisions/](docs/decisions/README.md). Settled questions stay settled until new evidence appears.

## This repository is public

Write as if a stranger reads every line. The owner's name, email, employer, server provider and specs, budget, and any customer data stay out of files, commits, issues and pull requests. Describe them by role instead, such as "the owner" or "our server".

## Where things go

| When you have | Put it in |
| --- | --- |
| a new decision | a new file in `docs/decisions/` |
| research | `docs/research/<slug>/`, touching only your own folder |
| a new topic, or a topic whose coverage changed | [docs/topic-tree.md](docs/topic-tree.md) |
| a skill for this project | `.claude/skills/usetarsee-<name>/`, after reading [docs/skills.md](docs/skills.md) |

Many branches run in parallel. Prefer adding a new file over editing a shared one.

## Finishing work

Follow [CONTRIBUTING.md](CONTRIBUTING.md) for branches, commits and pull requests. Run `bash scripts/check.sh` before you push; it is the same check that CI runs.

What needs the owner's approval first is in the [founding decisions](docs/decisions/2026-12-23-founding-decisions.md#who-decides-what).
