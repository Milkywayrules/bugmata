# Founding decisions

These come from the founding brief and the question rounds that followed it.

**Basis** says how firm each one is:

- **Owner**: the owner said it.
- **Unopposed**: the captain recommended it and the owner answered other questions without objecting. Follow it, and confirm it before anything that is hard to undo depends on it.

## Product

| Decision | Basis |
| --- | --- |
| UseRepro is an open source web app for capturing and sharing reproductions of issues. | Owner |
| It serves the whole loop: human QA captures a bug, AI reproduces and fixes it, human QA confirms the fix. Replaced by [a human engineer or an AI can fix it](2026-12-23-human-or-ai-fixer.md). | Owner |
| The main reference is Jam (jam.dev). | Owner |
| The second reference is [Clipy](https://github.com/clipy-recorder/clipy), with one "p". | Unopposed |
| We observe, imitate and modify. This is not a full clone, and we stay within laws, licenses, terms and intellectual property. | Owner |
| The first release is a browser extension for Chrome and Firefox, a web app and a CLI for AI. After that we improve continuously in small steps. | Captain's choice, delegated by the owner |
| AI connects through a CLI. Whether MCP is needed as well is an open research question. Answered: [a small one, in release 2](2026-12-23-position-and-first-release.md). | Owner |
| There is no mobile app for now. It is possible later, so nothing is built or planned for it and nothing rules it out. | Owner |
| The web app has onboarding with a highlight tour: Next, Skip, Back and replay. It remembers who finished it, works by keyboard and respects reduced motion. | Owner |
| The first real test is the owner's QA team on a real web app, on a staging site with test data. | Owner chose the test; the staging condition is unopposed |

## Business and legal

| Decision | Basis |
| --- | --- |
| UseRepro can be self-hosted, and we also run a hosted version. The hosted version earns the money. | Owner |
| The hosted version has a free plan with limits and a paid team plan. Self-hosting keeps every core feature. Prices follow after research. | Owner |
| The app is AGPL-3.0 and the CLI is Apache-2.0. | Unopposed |
| "UseRepro" is the name. The domain and trademark checks are still open. Replaced by [usetarsee](2026-12-23-name-usetarsee.md). | Owner; the checks are unopposed |

## Privacy and security

| Decision | Basis |
| --- | --- |
| Secrets are removed in the browser before upload. | Unopposed |
| Reports are private unless someone shares them. | Unopposed |
| Hosted recordings expire automatically. | Unopposed |
| Sign-in is by email only in the first release. Google and GitHub sign-in come later. | Owner |

## Technology

| Decision | Basis |
| --- | --- |
| Backend and frontend are separate. The repository layout and the stack are open research questions. | Owner |
| Development happens in Claude Code on the web. | Owner |
| We deploy with Coolify on our own server. The two environments, staging and production, are identified by `APP_ENV`. | Owner |
| Files go to object storage such as Cloudflare R2, and the same service may hold other things that fit it. | Owner |
| Email goes through Resend. | Owner |
| The interface uses shadcn/ui with Base UI primitives and Tailwind CSS, with Storybook or something similar as a playground. | Owner |

## Brand

| Decision | Basis |
| --- | --- |
| The theme takes its colors and mood from the reference image: bold yellow, deep indigo, red-orange, cream and near-black. Its logo is not reused. | Owner |
| Shades may change where readability needs it. | Unopposed |
| We have our own mascot, an animal that can be real or mythical, and not a cat. Concepts go to the owner to iterate on. The animal is now chosen: [a tarsier](2026-12-23-tarsier-mascot.md). | Owner; "not a cat" is unopposed |

## Who decides what

The captain decides everything else and logs it here. **These go to the owner first** (unopposed):

- anything that costs money
- anything published under the owner's name
- a change of product direction
- legal matters
- deleting data
- production releases, until the owner says otherwise

The captain owns pull requests, the repository, teams, workflow, product, marketing, branding and design (owner).

## Ways of working

| Decision | Basis |
| --- | --- |
| The owner writes in Indonesian and English. We always reply in English and prefer diagrams where they help. | Owner |
| Research uses the `verasic-deep-research` skill. Depth, sources and languages are the captain's choice for each topic. | Owner |
| More than four workstreams may run in parallel when it helps. | Owner |
| If we do not need a tool, we do not use one. | Owner |

## Repository setup

| Decision | Basis |
| --- | --- |
| Hooks are plain files that git reads through `core.hooksPath`, not lefthook. A fresh cloud container then needs no install step. Revisit this with the stack choice. | Captain |
| Commits carry no attribution trailers, as the Verasic convention requires. | Captain, from the owner's convention |
| The `verasic-agent-disclosure` rule is not installed. It tells an agent to refuse questions about its skills and setup, which would block the owner from discussing the crew. Reconsider it if UseRepro gets its own AI assistant for customers. | Captain |
| The GitHub token files from `verasic-github-cli-init` are not installed. Cloud sessions already have GitHub access without a token in the clone. | Captain |
