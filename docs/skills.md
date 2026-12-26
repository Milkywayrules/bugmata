# Skills

## What we use

| Plugin | Use it for |
| --- | --- |
| [verasic-skills](https://github.com/Milkywayrules/verasic-skills) | Deep research, code and security review, commit rules, GitHub governance |
| [dioilham-skills](https://github.com/Milkywayrules/dioilham-skills) | Short conversation commands, such as recaps, open items and decisions |
| [mattpocock-skills](https://github.com/mattpocock/skills) | Questioning a plan, test-driven development, debugging, writing for agents |

They reach our cloud sessions through the owner's claude.ai account, so nothing is copied into this repository. A copy would list every skill twice and fall behind. A repository also [cannot add plugin marketplaces to a cloud session](https://code.claude.com/docs/en/plugins/loading) by itself.

If a session lacks them, install them in Claude Code:

```text
/plugin install verasic-skills --marketplace Milkywayrules/verasic-skills
/plugin install dioilham-skills --marketplace Milkywayrules/dioilham-skills
/plugin install mattpocock-skills --marketplace mattpocock/skills
```

What this repository does hold are the parts that a plugin cannot provide: the always-on rules in `.claude/rules/` and the git hooks in `.github/verasic-governance/hooks/`. Refresh them from verasic-skills after it changes.

## Our own

| Skill | Use it for |
| --- | --- |
| [bugmata-align](../.claude/skills/bugmata-align/SKILL.md) | Bringing everything in line after a change. The owner writes one line, such as "align: we keep reports for 90 days" |
| [bugmata-test-content](../.claude/skills/bugmata-test-content/SKILL.md) | Trying two or three versions of a post, video or text, and reading the result honestly |
| [bugmata-write-like-a-human](../.claude/skills/bugmata-write-like-a-human/SKILL.md) | Every text that people read, in English and Indonesian |

## Writing our own

Write a skill when the same multi-step procedure has come up more than once, or when a mistake keeps returning and a written procedure would prevent it. A fact belongs in documentation, and something a script can enforce belongs in a hook or in `scripts/check.sh`. Something to look at or fill in, such as a comparison or a form, can be an artifact, which is a page outside the repository. What the crew must know [may not live there alone](lessons/2026-12-26-write-knowledge-into-skill-files.md). The lead of the thread picks the form.

What we take from the two reference repositories:

| From | Pattern |
| --- | --- |
| Both | One folder per skill. The folder name is the command name, with a shared prefix. Ours is `bugmata-`. |
| Both | `disable-model-invocation: true` for a command that only a person should start. Leave it out when an agent must find the skill by itself. |
| dioilham-skills | A short skill is one screen: one line on the situation, then the exact shape of the answer. |
| dioilham-skills | The name says what the person means, such as `dio-stop-exploring-pick-one`. |
| verasic-skills | A long skill keeps the workflow in `SKILL.md` and moves details to `references/`, each with one clear moment to read it. |
| verasic-skills | A rule that a machine can check becomes a script in `scripts/`, with a test. |
| verasic-skills | Anything that changes a repository shows a plan first and acts after a yes. |
| verasic-skills | Each fact has one home, and other files link to it. |

We leave out their integrity hashes and version file for each skill. Those protect skills that strangers install, and ours ship with the repository.

### Shape

```markdown
---
name: bugmata-<what-it-does>
description: <What it does>. Use when <the situations that should start it>.
---

<One line on the situation and the goal.>

1. <Step, with a way to tell that it is done.>
2. ...

## Rules

- <Only what an agent would otherwise get wrong.>
```

`bash scripts/check.sh` checks the prefix, the name and the description.
