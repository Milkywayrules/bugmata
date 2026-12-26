# Contributing

We are building the first release. Ideas and bug reports are welcome as [issues](https://github.com/Milkywayrules/bugmata/issues/new/choose). We do not accept outside code yet, because the contributor terms are still open (see [legal in the topic tree](docs/topic-tree.md#7-legal-and-trust)).

The rest of this page is for the crew.

## Workflow

```mermaid
flowchart LR
  A[Branch from main] --> B[Commit]
  B --> C[Open a pull request]
  C --> D{ci passes?}
  D -- no --> B
  D -- yes --> E[Review the diff]
  E --> F[Squash and merge]
  F --> G[Delete the branch]
```

1. Run `bash scripts/setup.sh` once per clone to turn on the git hooks.
2. Branch from `main` and name the branch `<type>/<short-topic>`, such as `feat/console-capture`. Branches that Claude Code names itself (`claude/...`) are fine too.
3. Keep one topic per branch, so that branches can merge in any order.
4. If you changed a rule, number, name or process, bring everything that depends on it in line with the [align skill](.claude/skills/bugmata-align/SKILL.md).
5. Run `bash scripts/check.sh`, and `bash scripts/check-code.sh` when you changed code. Then push.
6. Open a pull request and fill in the template. It is [the record of the work](docs/decisions/2026-12-26-the-pull-request-is-the-record.md), so its "Done when" list is the one from before you began. An issue is only for a bug or an idea that waits.
7. When `ci` passes and the diff has been reviewed, squash and merge. The pull request title becomes the commit on `main`.

The captain owns pull requests. The crew [merges its own reviewed work](docs/decisions/2026-12-23-crew-merges-reviewed-work.md), and the owner sees a pull request only when it is escalated.

## Commit messages

We follow the [Verasic commit convention](.claude/rules/verasic-git-commits-convention.md). In short: `type(scope): summary` with a lowercase imperative summary, a body that explains why, and no attribution trailers.

Mark a breaking change with `!`, such as `feat(cli)!: rename the export command`.

## Hooks

| Hook | What it does |
| --- | --- |
| `commit-msg` | Rejects messages that break the convention, and strips attribution trailers |
| `pre-commit` | Warns when you commit on `main` |
| `pre-push` | Blocks a direct push to `main` |

They live in `.github/verasic-governance/hooks/` and are copies from [verasic-skills](https://github.com/Milkywayrules/verasic-skills). Fix a problem there first, then copy the new version here. We point git at that folder instead of using lefthook, so that a fresh cloud container needs no install step.

In an emergency, `VERASIC_GOVERNANCE_BYPASS=1 git push origin main` skips the push block of the local hook. GitHub protects `main` too, so the owner also has to turn the ruleset off first. Say why in the next pull request.

## Versions and releases

See [docs/versioning.md](docs/versioning.md).
