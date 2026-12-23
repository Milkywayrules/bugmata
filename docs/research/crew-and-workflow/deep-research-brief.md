# Crew, workflow, memory and versioning

How should an all-AI crew be organized for one owner who writes no code? Researched on 2026-12-23 with the `verasic-deep-research` skill at standard depth, in English, Indonesian and Chinese. The rules that follow from it are in the [proposed operating model](operating-model.md).

## Answer

- **Crew:** a captain and nine members in four teams, split by surface rather than job title. Each is a role plus personalities, kept as an agent definition. Personality sets the tone only.
- **Workflow:** continuous flow with limits on open work, instead of Scrum. GitHub issues hold the state.
- **Memory:** no tool now. Decisions and lessons are committed files, and tests hold whatever a machine can check.
- **Learning loop:** a mistake becomes a fix and a lesson. If it returns, it moves into a stronger guard, from a written rule up to a test or a design change.
- **Versioning:** keep the three levels already in this repository, and try release-please as the release tool.

## Reasoning

### What the platform allows

Our threads load a repository's root instructions, skills and agents. They ignore its hooks, permission rules and MCP servers [S1]. Anything that must always hold therefore belongs in CI, not in a Claude Code hook. This also removes the usual way in for most memory tools.

Claude Code's agent teams have direct messages and a shared task list, but they are experimental and off by default. They also skip the skills that a member's definition preloads, a feature that ordinary helpers have [S2], [S3]. Neither page says that they work in cloud threads.

We tested the rest in a project thread on Claude Code 2.1.357:

| Test | Result |
| --- | --- |
| Message another thread and get an answer | Works in both directions |
| Run four helpers at once | Works |
| Helper messages another helper | No tool for it |
| Helper starts its own helper | No tool for it; the environment sets the depth to 1 |
| Use an agent file added during the session | Not found; definitions load when a session starts |
| Start a nested `claude -p` | Refused: not signed in inside the container |
| Read planning statuses and issue types for this repository through REST | Works. Writing them is not tested |
| Read a user's GitHub Projects boards | Refused: only repository paths are allowed |

### Few agents, split by what they must know

Anthropic advises splitting by context. It saw agents that were split by job spend more tokens on coordination than on work [S4]. Cognition goes further: extra agents add intelligence while one of them writes [S5]. The Claude Code guide says each teammate should own different files [S2].

Results depend on the task. A study of 260 setups found effects from +80.8% on work that divides well to -70.0% on sequential planning, and setups without a central check spread errors further [S6]. Cursor found that agents without any hierarchy avoided risk [S7].

There is evidence the other way. Anthropic built a compiler with 16 agents and no orchestrator, coordinating through files and git [S9]. That supports shared state and strong tests, not open conversation. In one benchmark, chat between coding agents did not raise their success [S8].

This gives us one light captain, builders who own a surface from code to tests, and direct messages only for contracts and blockers.

### Role carries quality, personality carries tone

Personas did not improve accuracy on factual questions [S10], and in another study they lowered it from 71.6% to 68.0% [S11]. Yet personality prompts raised code generation results in 23 of 28 combinations [S12]. None of these tested our setup. Personality is therefore safe as a voice and unsafe as a quality tool.

### Review once with fresh eyes, then test

On 30 artifacts, a review in a fresh session beat a second review in the same session, 28.6% against 21.7% F1. It was not significantly better than other review styles once the runs were averaged [S13]. A follow-up found one round best, because more rounds added false alarms, but that round found only 52.9% of the planted errors [S14]. Neither study measured tests. Making tests and a staging check separate gates is our own judgment.

### Flow instead of sprints

The Kanban Guide asks a team to control how much work is open [S16]. A Scrum.org article argues that these limits should still follow human attention when agents write the code [S15]. DORA finds that small batches amplify the benefit of AI [S17]. No source says that flow replaces Scrum for AI crews. That is our choice, because our only human makes decisions and does not attend ceremonies.

Heavy specification is criticized for adding a second thing to review [S18], so a spec is one page and only for risky or large work.

### GitHub as the record

Issues have planning statuses in the REST API [S19]. They are a preview, so labels are the fallback. A required approval would block every merge, because all threads act as one account and authors cannot approve their own work. Approvals can be set to 0 [S20]. Anyone with push access can post a status [S21], so a "reviewed" mark proves nothing about who reviewed.

### No memory tool

| Question | codebase-memory-mcp | Graphify | Files, skills and tests |
| --- | --- | --- | --- |
| What it does | Builds a graph of code relations | Builds a graph of code and documents | Holds decisions, lessons and checks |
| Problem it solves for us | Cheaper code search, once the code is large | The same, plus documents | Not repeating mistakes |
| Works in our cloud threads | Its MCP server would not load from the repository | Skill files would, hooks would not | Yes |
| Survives the container | Only if the generated graph is committed | Only if the generated graph is committed | Yes, once pushed |
| License | MIT | Apache-2.0 | Ours |
| Maintenance | Active, latest 0.13.0 this month | Active, latest 0.9.132 this month | Us |
| Security and privacy | Five published vulnerabilities, fixed. Reports no telemetry | One that could copy host files into a shared graph, fixed. Reports no telemetry | Reviewed like code |
| Effort | Reinstall and index in each container | Rebuild and commit; conflicts between branches are likely | Discipline to write and prune |
| Evidence | Its own paper: 83% answer quality against 92% for plain exploration, with ten times fewer tokens [S23] | Independent reports are few and mostly negative | See below |

Sources: [S22], [S23], [S24]. Other tools were checked briefly. claude-mem stores sessions outside the repository [S32]. beads and Backlog.md would be a second task tracker beside GitHub. basic-memory adds little to plain Markdown. mem0 needs a service of its own. Serena is the best later candidate if finding code becomes slow.

Files are not magic either. A study of instruction files found no general gain in success and more than 20% extra cost [S25]. They help with practices that an agent could not guess, so ours stay short.

**How this supports the learning loop:** a lesson in a pull request can be reviewed, tested, traced and deleted. A memory database hides all four.

### Learning loop

Repeated misses belong in enforcement, not in louder text [S27]. Skills that agents wrote for themselves scored below having no skills in one benchmark, while curated ones helped [S26]. So someone other than the author tries each new skill. Planted text in instruction files can steer later sessions [S28], which matters in a public repository, so lessons enter only through review.

### Versioning

release-please supports several parts in one repository [S29]. Pull requests that it opens with the default token do not start CI [S30], which would block a protected branch. That is why it is a trial. Coolify's rollback does not undo database migrations [S31], so each migration must work with the previous version.

## Confidence

**Overall: 69/100.** Scores are structured estimates, not statistics. The weights come from the skill's `technical` pack, which caps scores at 90.

| Code | Axis | What it measures |
| --- | --- | --- |
| SQ | Source quality | Authority of the sources |
| EC | Evidence convergence | Independent sources that agree |
| CG | Claim grounding | How directly the text supports the claim |
| CO | Coverage | Scope, time and alternatives |
| VR | Verification rigor | How well we could check it |

| Claim | SQ | EC | CG | CO | VR | Score | Weakest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1. Project threads load a repository's root instructions, skills and agents, but not its hooks, permission rules or MCP servers. | 95 | 60 | 95 | 85 | 95 | **87** | EC |
| C2. Crew members fit subagent definitions; agent teams do not fit our cloud threads today. | 90 | 60 | 75 | 70 | 80 | **76** | EC |
| C3. Few agents split by context, with one writer per area, beat many agents split by job title. | 75 | 65 | 65 | 55 | 70 | **67** | CO |
| C4. Free chat between coding agents does not by itself raise success. | 75 | 40 | 80 | 45 | 60 | **61** | EC |
| C5. Personality prompts have mixed effects, so they should not carry quality. | 80 | 55 | 80 | 45 | 75 | **68** | CO |
| C6. One fresh review is a sensible default, and it misses many defects. | 75 | 50 | 75 | 45 | 70 | **64** | CO |
| C7. Flow with limits set by human attention suits an AI crew better than sprints. | 65 | 55 | 60 | 50 | 65 | **60** | CO |
| C8. Written specs help only when the work is risky enough to justify reading them. | 60 | 45 | 65 | 50 | 60 | **57** | EC |
| C9. GitHub issues can hold our state through the REST API. | 90 | 60 | 85 | 80 | 85 | **81** | EC |
| C10. With one shared account, CI is a real gate and a review mark is only a record. | 90 | 60 | 85 | 80 | 85 | **81** | EC |
| C11. No memory tool now: the two named candidates index code rather than remember lessons. | 70 | 55 | 75 | 65 | 65 | **66** | EC |
| C12. Instruction files should stay short and hold only what is not obvious. | 80 | 60 | 75 | 60 | 75 | **71** | EC |
| C13. Lessons need review and should move into enforced checks. | 75 | 55 | 70 | 55 | 65 | **65** | EC |
| C14. release-please fits our versioning if three trial checks pass. | 85 | 45 | 65 | 60 | 65 | **65** | EC |
| C15. Migrations must work with the previous version of the app. | 85 | 45 | 75 | 70 | 70 | **70** | EC |

The lead checked 7 of 32 sources directly. The others were read by research helpers, and the references mark them.

## Conflicts

- **Personality:** S10 and S11 found no gain or a loss. S12 found a gain for code. We use it for tone only.
- **Hierarchy:** S7 needed it and S9 worked without it. S9 had strong tests and shared state, which we copy.
- **Review rounds:** S14 prefers one round, while Cognition reports good results from repeated loops [S5]. We allow a second look at the fixes only.
- **Code maps:** S23 shows lower quality at much lower cost. The answer may change when our code is large.

## Unverified

- Whether agent definitions from this repository load in new project threads. The documentation says so.
- Whether hooks inside an account-level plugin run in project threads.
- Whether our threads can set planning statuses, types and commit statuses.
- Whether release-please can update the extension's manifest and use our tag format.
- Any result for an owner who does not code with an all-Claude crew. We found no study.
- Community views on Kaskus, Threads, Instagram, TikTok, Facebook, X and Zhihu. Searches found nothing usable, and we skip posts that need a login. The Indonesian and Chinese pages we did find added opinion, not measurements.

## References

- [S1] [Let Claude coordinate ongoing work with Projects](https://code.claude.com/docs/en/claude-projects.md), T0, accessed 2026-12-23
- [S2] [Orchestrate teams of Claude Code sessions](https://code.claude.com/docs/en/agent-teams.md), T0, accessed 2026-12-23
- [S3] [Create custom subagents](https://code.claude.com/docs/en/sub-agents.md), T0, accessed 2026-12-23 (checked by a helper only)
- [S4] [Building multi-agent systems: when and how to use them](https://claude.com/resources/articles/building-multi-agent-systems-when-and-how-to-use-them), T1, accessed 2026-12-23 (checked by a helper only)
- [S5] [Multi-agents: what's actually working](https://cognition.com/blog/multi-agents-working), T1, accessed 2026-12-23 (checked by a helper only)
- [S6] [Towards a science of scaling agent systems](https://arxiv.org/abs/2512.08296), T0, accessed 2026-12-23
- [S7] [Scaling long-running autonomous coding](https://cursor.com/blog/scaling-agents), T1, accessed 2026-12-23 (checked by a helper only)
- [S8] [CooperBench](https://arxiv.org/html/2601.13295), T0, accessed 2026-12-23 (checked by a helper only)
- [S9] [Building a C compiler with parallel agents](https://www.anthropic.com/engineering/building-c-compiler), T1, accessed 2026-12-23 (checked by a helper only)
- [S10] [Personas in system prompts do not improve performance](https://arxiv.org/abs/2311.10054), T0, accessed 2026-12-23
- [S11] [PRISM: expert personas](https://arxiv.org/html/2603.18507), T0, accessed 2026-12-23 (checked by a helper only)
- [S12] [Personality-guided code generation](https://arxiv.org/html/2411.00006v2), T0, accessed 2026-12-23 (checked by a helper only)
- [S13] [Cross-context review](https://arxiv.org/abs/2603.12123), T0, accessed 2026-12-23
- [S14] [Multi-turn review and its limits](https://arxiv.org/html/2603.16244v1), T0, accessed 2026-12-23 (checked by a helper only)
- [S15] [Do WIP limits still make sense when agents write code?](https://www.scrum.org/resources/blog/do-wip-limits-still-make-sense-when-agents-write-code), T2, accessed 2026-12-23 (checked by a helper only)
- [S16] [The Kanban Guide](https://kanbanguides.org/english/), T0, accessed 2026-12-23 (checked by a helper only)
- [S17] [DORA: working in small batches](https://dora.dev/capabilities/working-in-small-batches/), T1, accessed 2026-12-23 (checked by a helper only)
- [S18] [Spec-driven development: three tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html), T1, accessed 2026-12-23 (checked by a helper only)
- [S19] [REST API: issues](https://docs.github.com/en/rest/issues/issues), T0, accessed 2026-12-23 (checked by a helper only)
- [S20] [Available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets), T0, accessed 2026-12-23
- [S21] [REST API: commit statuses](https://docs.github.com/en/rest/commits/statuses), T0, accessed 2026-12-23 (checked by a helper only)
- [S22] [codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp), T1, accessed 2026-12-23 (checked by a helper only)
- [S23] [codebase-memory-mcp preprint](https://arxiv.org/html/2603.27277v1), T1, accessed 2026-12-23 (checked by a helper only)
- [S24] [Graphify](https://github.com/Graphify-Labs/graphify), T1, accessed 2026-12-23 (checked by a helper only)
- [S25] [Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988), T1, accessed 2026-12-23
- [S26] [SkillsBench](https://arxiv.org/abs/2602.12670), T1, accessed 2026-12-23 (checked by a helper only)
- [S27] [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices), T0, accessed 2026-12-23 (checked by a helper only)
- [S28] [Agent memory poisoning](https://arxiv.org/abs/2607.14611), T1, accessed 2026-12-23 (checked by a helper only)
- [S29] [release-please](https://github.com/googleapis/release-please), T0, accessed 2026-12-23 (checked by a helper only)
- [S30] [release-please-action](https://github.com/googleapis/release-please-action), T0, accessed 2026-12-23 (checked by a helper only)
- [S31] [Coolify rollbacks](https://coolify.io/docs/applications/deployments/rollbacks), T0, accessed 2026-12-23 (checked by a helper only)
- [S32] [claude-mem](https://github.com/thedotmack/claude-mem), T1, accessed 2026-12-23 (checked by a helper only)

## Recommendation

Approve the operating model, then test it on one small real task before the crew grows. The first retrospective should decide which of these rules earn their place.
