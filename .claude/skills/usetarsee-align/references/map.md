# What can go out of date

Every tracked file belongs to the first area below that matches it. A pattern that ends in `/` covers the whole folder. `areas.py check` fails when a file has no area, so a new folder needs a row here.

"Always read" names the kinds of change for which you open the area even when the search finds nothing.

"Phase" means that the project moves on, such as from planning to building, or to a release.

## Files in this repository

| Area | Files | Always read for |
| --- | --- | --- |
| Entry points | `AGENTS.md` `CLAUDE.md` `README.md` `CONTRIBUTING.md` `SECURITY.md` | every change |
| Decisions | `docs/decisions/` | every change |
| How the crew works | `docs/research/crew-and-workflow/operating-model.md` `docs/skills.md` `docs/versioning.md` | process, phase, roles, tools, limits |
| Crew members | `crew/` `.claude/agents/` | process, roles, tools, limits |
| Skills and rules | `.claude/` | process, wording, languages, tools |
| Checks and hooks | `scripts/` `.github/` | process, names, folders, commands |
| Topic tree and docs index | `docs/README.md` `docs/topic-tree.md` `docs/lessons/README.md` `docs/research/README.md` | scope, phase, new topics, new folders |
| Lessons | `docs/lessons/` | process. History: change only the status |
| Research | `docs/research/` | nothing. History: add a dated note if a reader could act on it |
| Report format and rules | `packages/contract/` | product behavior, format, limits |
| CLI | `packages/cli/` | product behavior, commands, wording for AI tools |
| Design system | `packages/ui/` | look, names, wording |
| API and database | `apps/api/` | product behavior, limits, privacy |
| Web app | `apps/web/` | product behavior, wording, names |
| Extension | `apps/extension/` | product behavior, permissions, privacy, wording |
| Practice app | `apps/practice/` | capture, reproduction tests |
| Logo, mascot and icons | `brand/` | name, look |
| Hosting | `deploy/` `compose.dev.yml` `.dockerignore` | services, settings, commands |
| Project setup | `package.json` `bun.lock` `bunfig.toml` `tsconfig.base.json` `.editorconfig` `.gitignore` `.oxfmtrc.json` `.oxlintrc.json` | names, commands, tools |
| Licenses | `LICENSE` `LICENSES/` | license, name |

## Places outside the files

| Place | How to reach it | Always read for |
| --- | --- | --- |
| Open issues, milestones and labels | `gh api repos/<owner>/<repo>/issues` and `/milestones` | scope, phase, names, process |
| Open pull requests | `gh api repos/<owner>/<repo>/pulls`. Tell their thread, don't edit them | every change |
| Repository name, description and rules on GitHub | Only the owner can change them | name, position, checks |
| Shared project folder | `/mnt/project-files/`. Its README files only. Read the whole file again before you change it | process, console, names |
| Live documents that a decision or README links to | The document tools, if the session has them | phase, and the topic of the document |
| Project instructions | Only the owner can change them. Link `[Project settings](#project-settings/instructions)` in a project thread and offer the exact text | process, phase, names |
| Private repository, console and accounts | Its own `map.md` | process, marketing, prices, names |
