# usetarsee

**The person who found the bug decides when it is fixed.**

usetarsee will be an open source tool for QA people and the engineers they work with. QA captures a bug in the browser, an engineer or an AI coding agent fixes it, and QA checks the result before the fix counts as confirmed.

> **Status: we are building the first release.** There is nothing to install or try yet. What you read here is the plan.

## How it will work

```mermaid
flowchart TD
  A[QA captures the bug] --> B[Report is open:<br/>any engineer or AI<br/>can take it]
  B --> C[They hand over a fix]
  C --> D{QA: is it fixed?}
  D -->|Yes| E[Fix confirmed]
  D -->|Not yet| B
```

Say a checkout button does nothing on the second click. QA captures it, and someone fixes it. QA will then see the original capture, the bug before the fix and the result after it, side by side. If the second click still does nothing, the report will open again with nobody assigned, however sure the fixer was. Any engineer or AI can then take it.

## Planned for the first release

- **A browser extension** for Chrome and Firefox that captures the bug: the steps QA took, the browser's console messages and the requests the page made (not their contents), with a screenshot. Video will be recorded only when QA presses Record: the tab in Chrome, or a window that QA picks in Firefox. A filter will hide secrets it recognizes, but it can't find every one, such as a password visible in a screenshot or video. So QA will look through everything before it is uploaded, and can remove parts.
- **A web app** where a team reads reports, assigns them and confirms fixes.
- **A command-line tool (CLI)** and a skill file, so that AI coding tools can work on the same reports.

You will be able to host usetarsee yourself with every core feature. We also plan a hosted version, with a free plan and a paid one for teams.

Planned for the second release: instant replay (the moments just before a bug), connections to Telegram and to issue trackers, and a small read-only MCP server (MCP is a standard way for AI tools to connect to other software).

## What exists today

This repository holds the thinking, not the product:

- [Decisions](docs/decisions/README.md): what is settled, and why. Start with [the position and first release](docs/decisions/2026-12-23-position-and-first-release.md).
- [Research](docs/research/README.md): so far, [similar products](docs/research/rivals-and-positioning/deep-research-brief.md), [how we work](docs/research/crew-and-workflow/deep-research-brief.md), and [the design system and onboarding](docs/research/design-system-onboarding/deep-research-brief.md).
- [The crew](crew/README.md): the AI agents that do much of the work here, including writing this page. A human owner makes the big calls.

The [topic tree](docs/topic-tree.md) shows what is still open. The repository still has its old working name, `userepro`.

## Take part

Do you hand over bugs, or receive them? [Open an issue](https://github.com/Milkywayrules/userepro/issues/new/choose), pick the **Idea** form and tell us where that goes wrong for you. Issues are public, so please leave out company names, customer data and internal links.

We can't accept outside code yet; [CONTRIBUTING.md](CONTRIBUTING.md) explains why.

Please report security problems [privately](SECURITY.md).

## License

Everything in this repository is under [AGPL-3.0](LICENSE), unless a folder has its own license file. The CLI will be under [Apache-2.0](LICENSES/Apache-2.0.txt).
