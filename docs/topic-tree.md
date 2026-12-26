# Topic tree

Everything bugmata has to decide or build. It starts from the founding brief and adds the topics that the brief did not mention.

## Overview

```mermaid
mindmap
  root((bugmata))
    1 Product
      Users and loop
      Capture
      Report
      Handoff to the fixer
      Sharing and teams
      Onboarding
    2 Engineering
      Architecture
      Extension
      Backend and data
      Media
      CLI
      Quality
    3 Infrastructure
      Deployment
      Storage and email
      Observability
      Backups and abuse
    4 Security and privacy
      Accounts
      Application
      Captured data
      Supply chain
    5 Design
      Design system
      Interaction
      Accessibility
      Writing
    6 Brand and marketing
      Name
      Identity and mascot
      Launch
      Community
    7 Legal and trust
      Licenses
      Privacy law
      Reference products
      Store rules
    8 Business
      Plans and prices
      Payments
      Support
    9 Crew and operations
      Teams
      Workflow
      Learning loop
      Tooling
      Repository
```

```mermaid
flowchart LR
  R[Research tracks] --> P[Plan approved<br/>by the owner]
  P --> B[Now: build the<br/>first release]
  O[open topics] -. picked up before<br/>they block something .-> B
```

## How to read the labels

| Label | Meaning |
| --- | --- |
| `rivals` | Research track: rivals, features and positioning, [kept privately](decisions/2026-12-24-business-files-are-private.md) |
| `stack` | Research track: stack, security and hosting |
| `design` | Research track: design system, onboarding and accessibility |
| `crew` | Research track: crew, workflow and tooling |
| `mascot` | Mascot concepts |
| `growth` | Research track: marketing, social content and first customers, [kept privately](decisions/2026-12-24-business-files-are-private.md) |
| `settled` | Decided in the [founding decisions](decisions/2026-12-23-founding-decisions.md) or set up in this repository |
| `open` | Nobody covers it yet; see [the open topics](#open-topics-and-when-they-matter) |
| `later` | Deliberately not in the first release |

➕ marks a topic that the brief did not mention. A label covers everything below it until another label replaces it. The labels show the planned scope of each track, so a finished report may still leave a gap: update the label when it does.

## 1. Product

- **1.1 Users and loop** `settled`
  - 1.1.1 QA captures, [a human engineer or an AI fixes](decisions/2026-12-23-human-or-ai-fixer.md), QA confirms
  - 1.1.2 Who we serve first: teams where human QA hands bugs to engineers and AI agents
  - 1.1.3 ➕ What makes a report good enough for an AI to reproduce the bug: a test set of real bugs, and how we measure success `stack` ([the rule](decisions/2026-12-23-position-and-first-release.md#a-test-comes-first), [the 20-bug test](research/twenty-bug-test/deep-research-brief.md)); the real extension reached 19 of 20; a private app and real testers are still untested
  - 1.1.4 ➕ Product measures, such as time from capture to confirmed fix `open`
- **1.2 Market** `rivals` ([kept privately](decisions/2026-12-24-business-files-are-private.md))
  - 1.2.1 Jam: full feature list, and what is useful to us
  - 1.2.2 Clipy
  - 1.2.3 Others: open source, paid tools, session replay and error tracking
  - 1.2.4 What users complain about in each
  - 1.2.5 Our edge: does anyone already own the whole loop?
  - 1.2.6 What we add, adjust or drop
- **1.3 Capture** `settled` for release 1: [what a capture contains](decisions/2026-12-23-what-a-capture-contains.md), [keys and chosen options](decisions/2026-12-24-keys-and-chosen-options.md), [a field that was left empty](decisions/2026-12-24-a-field-that-was-left-empty.md)
  - 1.3.1 Screenshot, with drawing and solid boxes over private parts
  - 1.3.2 Recording of a tab, window or screen, with microphone
  - 1.3.3 Instant replay: the last moments before the bug, always on `later`
  - 1.3.4 Technical context: console, network, clicks, page address, browser and screen size `settled`
  - 1.3.5 ➕ Steps to reproduce, written automatically from the user's actions `settled`
  - 1.3.6 ➕ Page recording: the page's changes from the moment QA presses Start, compared with plain video `later`
  - 1.3.7 ➕ Capture in private windows and across tabs `later`
  - 1.3.8 ➕ Bad conditions: connection lost and tab closed `settled`: [the extension](../apps/extension/README.md#how-a-recording-goes). A very long recording `open`
- **1.4 Report** `rivals`
  - 1.4.1 Viewer with video, console and network on one timeline
  - 1.4.2 Comments, status and assignee
  - 1.4.3 Search, folders and tags
  - 1.4.4 ➕ Finding duplicates
  - 1.4.5 ➕ The confirm step: what QA sees after a fix, and [what happens when they reject it](decisions/2026-12-23-when-qa-rejects-a-fix.md) `settled`
- **1.5 Handoff to the fixer**
  - 1.5.1 CLI: commands, sign-in and output that an agent can read `rivals`
  - 1.5.2 Whether MCP is needed too `rivals`
  - 1.5.3 ➕ The report format: documented, versioned and small enough for a model's context `settled`: [the contract](../packages/contract/README.md)
  - 1.5.4 ➕ Turning a report into an automated test `settled` for release 1: [a draft that the fixer finishes](decisions/2026-12-24-reproduction-tests.md)
  - 1.5.5 ➕ Hostile text inside a report that tries to instruct the AI (prompt injection) `settled` for the CLI: [other people's text is marked](../packages/cli/README.md#rules)
  - 1.5.6 ➕ Reporting back: how the fixer says "fixed in this commit", in the web app or the CLI `settled`: [the hand-over](../packages/contract/README.md#status)
  - 1.5.7 ➕ The engineer's side in the web app: accept a report, work on it and hand it back `settled`: [the web app](../apps/web/README.md)
- **1.6 Sharing and teams** `rivals`
  - 1.6.1 Private by default, share by link, expiry
  - 1.6.2 Workspaces, roles and invitations
  - 1.6.3 ➕ Notifications by email and in the app `open`
  - 1.6.4 Integrations with chat, Telegram first, and with issue trackers `later`
  - 1.6.5 A widget that customers use on a website `later`
- **1.7 Onboarding** `design`
  - 1.7.1 First run in the web app
  - 1.7.2 Highlight tour, and an existing library compared with our own
  - 1.7.3 Onboarding inside the extension
  - 1.7.4 ➕ Empty states and a sample report
- **1.8 Languages** ➕ `open`
  - 1.8.1 English only, or Indonesian too
  - 1.8.2 Text prepared for translation from the start
- **1.9 Mobile app** `later`

## 2. Engineering

- **2.1 Architecture** `stack`
  - 2.1.1 Language, frameworks and repository layout `settled`: [code layout](decisions/2026-12-23-code-layout.md)
  - 2.1.2 API style, and types shared by web, extension and CLI
  - 2.1.3 ➕ Compatibility between versions of the extension, CLI and self-hosted servers
  - 2.1.4 ➕ Background jobs, such as video processing and expiry
- **2.2 Browser extension** `stack`
  - 2.2.1 One codebase for Chrome and Firefox (Manifest V3 differences)
  - 2.2.2 Smallest possible set of permissions
  - 2.2.3 Recording and console or network access in each browser
  - 2.2.4 ➕ Overhead on the page being recorded
  - 2.2.5 ➕ Connecting the extension to a self-hosted server
  - 2.2.6 ➕ Edge, Brave, Arc and Safari `later`
- **2.3 Backend and data** `stack`
  - 2.3.1 Database, schema, migrations and indexes
  - 2.3.2 Keeping each workspace's data separate
  - 2.3.3 ➕ Deleting for real: files, database rows and backups
  - 2.3.4 ➕ Limits and quotas for each plan
- **2.4 Media** `stack`
  - 2.4.1 Formats that every target browser can play
  - 2.4.2 Uploading in parts and resuming, straight to object storage
  - 2.4.3 ➕ Processing in the browser compared with on our server, which is small
- **2.5 CLI** `stack`
  - 2.5.1 Language and distribution
  - 2.5.2 Sign-in from a terminal and from a cloud agent
- **2.6 Quality**
  - 2.6.1 Unit, integration and end-to-end tests, including the extension in real browsers `stack`
  - 2.6.2 Continuous integration that needs no private machine `stack`
  - 2.6.3 ➕ Speed budgets for pages, capture and API `open`
  - 2.6.4 ➕ Test pages with known bugs, to prove that capture works `settled`: [the practice app](../apps/practice/README.md)

## 3. Infrastructure

- **3.1 Deployment** `stack`
  - 3.1.1 Coolify resources for staging and production, identified by `APP_ENV` ([names of settings](decisions/2026-12-25-names-of-settings.md))
  - 3.1.2 Containers, health checks and rollback
  - 3.1.3 Database changes without downtime
  - 3.1.4 Sharing one server with other applications: memory and processor limits
- **3.2 External services** `settled`
  - 3.2.1 Object storage such as Cloudflare R2
  - 3.2.2 Email through Resend
  - 3.2.3 Limits, prices and how to leave each service `stack`
  - 3.2.4 ➕ Domain records, certificates and email reputation (SPF, DKIM, DMARC) `open`
- **3.3 Observability** ➕ `open`
  - 3.3.1 Logs, errors and uptime `settled`
  - 3.3.2 Alerts that reach someone `settled`
  - 3.3.3 A public status page
- **3.4 Continuity** ➕ `open`
  - 3.4.1 Backups, and restore drills that prove they work `settled`
  - 3.4.2 What we do when the server is lost
- **3.5 Abuse and cost** ➕ `open`
  - 3.5.1 Rate limits `settled`: [one file](../apps/api/README.md#limits). Limits on free accounts `open`
  - 3.5.2 Illegal or harmful uploads, and how people report them
  - 3.5.3 A warning before a service starts to cost more
- **3.6 Self-hosting** ➕ `open`
  - 3.6.1 An installation that works in minutes. A [hosting guide](../deploy/README.md) for Coolify exists
  - 3.6.2 Upgrades, and storage and email without our providers

## 4. Security and privacy

- **4.1 Accounts** `stack`
  - 4.1.1 Email sign-in: password, link or code
  - 4.1.2 Sessions, recovery and signing out everywhere
  - 4.1.3 Tokens for the CLI and the extension: scope, expiry and revoking
  - 4.1.4 Google and GitHub sign-in `later`
  - 4.1.5 Company single sign-on `later`
- **4.2 Application** `stack`
  - 4.2.1 OWASP Top 10 and ASVS as the checklist
  - 4.2.2 Authorization on every object
  - 4.2.3 Browser defenses: content security policy, cookies and cross-origin rules
  - 4.2.4 Database access, encryption and secrets
  - 4.2.5 ➕ Showing captured content safely, because a report holds text and HTML from unknown pages
  - 4.2.6 ➕ A written threat model
- **4.3 Captured data**
  - 4.3.1 Removing secrets in the browser: headers, cookies, tokens, form fields and page addresses `stack`
  - 4.3.2 Private by default and automatic expiry `settled`
  - 4.3.3 ➕ Secrets visible in video, where text rules cannot find them `open`
  - 4.3.4 ➕ Site owners' controls: mask an element or block capture `open`
  - 4.3.5 ➕ Record of who opened a report `open`
- **4.4 Supply chain** ➕ `open`
  - 4.4.1 Lockfiles and pinned CI actions `settled`. Dependency updates `settled`: [weekly proposals](../deploy/README.md#updates-of-packages-and-images)
  - 4.4.2 Who can publish the extension and the CLI, because one bad release reaches everyone
- **4.5 Incidents** ➕
  - 4.5.1 Private reporting of security problems `settled`
  - 4.5.2 Response plan, and telling affected users `open`

## 5. Design

- **5.1 Design system** `design`
  - 5.1.1 Color, type, spacing, shape and shadow taken from the reference image
  - 5.1.2 Readable contrast, light and dark themes
  - 5.1.3 shadcn/ui with Base UI primitives and Tailwind CSS
  - 5.1.4 Playground for each component `settled`: [Storybook](decisions/2026-12-23-storybook-playground.md)
  - 5.1.5 ➕ The same look inside the extension, isolated from the page's own styles
- **5.2 Interaction** `design`
  - 5.2.1 Keyboard first: shortcuts, command palette and conflicts with the browser
  - 5.2.2 Motion, and reduced motion
  - 5.2.3 Perceived speed, feedback and undo
  - 5.2.4 ➕ Empty, loading, error and offline states
- **5.3 Accessibility** `design`
  - 5.3.1 WCAG level and how we test it
  - 5.3.2 Screen readers and keyboard, including the video player and timeline
  - 5.3.3 ➕ Captions or transcripts for recordings `open`
- **5.4 Writing** ➕ `open`
  - 5.4.1 Voice and error messages `settled` ([writing skill](../.claude/skills/bugmata-write-like-a-human/SKILL.md))
  - 5.4.2 One glossary for the interface, the CLI and the documentation
- **5.5 Testing with people** ➕ `open`
  - 5.5.1 Watching real QA users try it
  - 5.5.2 Collecting feedback inside the product, ideally with bugmata itself

## 6. Brand and marketing

- **6.1 Name** ➕ `settled`: [bugmata](decisions/2026-12-24-name-bugmata.md)
  - 6.1.1 Domain
  - 6.1.2 Trademarks: a first search [found no conflict](decisions/2026-12-24-name-bugmata.md). A lawyer has not looked `open`
  - 6.1.3 Matching names on GitHub, npm, stores and social media
- **6.2 Identity**
  - 6.2.1 Mascot: [a yellow tarsier](decisions/2026-12-23-tarsier-mascot.md), its own name still open `mascot`
  - 6.2.2 Colors and mood `settled`: [yellow, indigo and red-orange](decisions/2026-12-23-look-and-colors.md)
  - 6.2.3 Logo, icons and extension icon `settled`: [the tarsier peeks around the name](decisions/2026-12-23-logo-peeking-tarsier.md), with files in [brand/](../brand/README.md). Social images `open`
- **6.3 Positioning** `settled`: [QA has the last word](decisions/2026-12-23-position-and-first-release.md)
  - 6.3.1 One sentence that says why someone should choose us
  - 6.3.2 ➕ Honest comparison pages `open`
- **6.4 Launch** ➕ `open`
  - 6.4.1 Landing page and demo
  - 6.4.2 Search, and being found and recommended by AI assistants
  - 6.4.3 Where to launch: GitHub, Hacker News, Product Hunt and Indonesian communities `growth`
  - 6.4.4 Store listings
- **6.5 Community** ➕ `open`
  - 6.5.1 Public roadmap and changelog
  - 6.5.2 Where users talk to us, and how fast we answer
- **6.6 User documentation** ➕ `open`
  - 6.6.1 Getting started, self-hosting and CLI reference
  - 6.6.2 Documentation that an AI agent can read
- **6.7 Social content and first customers** ➕ `growth` ([kept privately](decisions/2026-12-24-business-files-are-private.md))
  - 6.7.1 Channels, formats and a content calendar
  - 6.7.2 Honesty rules for content that we make ourselves
  - 6.7.3 From free user to paying team
  - 6.7.4 Measuring what brings teams, not views

## 7. Legal and trust

- **7.1 Licenses**
  - 7.1.1 AGPL-3.0 for the app, Apache-2.0 for the CLI `settled`
  - 7.1.2 ➕ Contributor terms, which decide whether we may ever offer another license `open`
  - 7.1.3 ➕ Code shared by the app and the CLI: which license it carries `settled`: [Apache-2.0](decisions/2026-12-23-code-layout.md)
  - 7.1.4 ➕ Licenses of our dependencies, fonts and images `open`
- **7.2 Privacy law** ➕ `open`
  - 7.2.1 Indonesia's personal data law (UU PDP) and the GDPR
  - 7.2.2 Privacy policy, and a data processing agreement for business customers
  - 7.2.3 Where data is stored, and requests to see or delete it
  - 7.2.4 Consent of the people who appear in a recording
- **7.3 Reference products** `rivals`
  - 7.3.1 What we may study, and what their terms forbid
  - 7.3.2 No copied code, text, images or distinctive look
- **7.4 Terms** ➕ `open`
  - 7.4.1 Terms of service and acceptable use
  - 7.4.2 Rules of the Chrome and Firefox stores: permissions, data use and review
  - 7.4.3 Which legal entity runs the hosted version

## 8. Business

- **8.1 Plans and prices** `rivals`
  - 8.1.1 Free plan limits and a paid team plan
  - 8.1.2 What rivals charge
  - 8.1.3 ➕ What one active team costs us `open`
- **8.2 Payments** ➕ `open`
  - 8.2.1 Provider that can pay out to Indonesia, and local payment methods
  - 8.2.2 Taxes, invoices, failed payments and refunds
- **8.3 Support** ➕ `open`
  - 8.3.1 Help for hosted customers compared with self-hosters
- **8.4 Leaving** ➕ `open`
  - 8.4.1 Export, and moving between hosted and self-hosted

## 9. Crew and operations

- **9.1 [Teams](operating-model.md#1-the-crew)** `settled`
  - 9.1.1 Structure that suits an all-AI crew
  - 9.1.2 Modular members: role plus personalities
  - 9.1.3 Working in parallel and talking to each other directly
  - 9.1.4 Form: agent definitions or something else
- **9.2 [Workflow](operating-model.md#3-workflow-continuous-flow)** `settled`
  - 9.2.1 Project management, states and complex cases
  - 9.2.2 Proposals and approvals
  - 9.2.3 ➕ Use of the Claude plan, and slowing down near its limits
- **9.3 [Learning loop](operating-model.md#6-learning-loop)** `settled`
  - 9.3.1 Capturing decisions, mistakes and lessons
  - 9.3.2 Retrospectives, and where each lesson belongs
- **9.4 [Tooling](operating-model.md#5-memory)** `settled`
  - 9.4.1 Whether we need a memory tool
  - 9.4.2 Whether we need a reverse engineering tool `rivals`
- **9.5 Repository** `settled`
  - 9.5.1 [Skills](skills.md) and rules
  - 9.5.2 [Contribution rules](../CONTRIBUTING.md), templates, hooks and checks
  - 9.5.3 [Versioning](versioning.md) at three levels
  - 9.5.4 ➕ Enforced protection of `main` on GitHub `settled`: a pull request and the check `ci` are required
- **9.6 Continuity** ➕ `open`
  - 9.6.1 Who holds the accounts for the domain, stores, email and storage
  - 9.6.2 How the owner gets back in if an account is lost

## Open topics and when they matter

Nobody covers these yet, or only in part. The order follows what each one would block.

| When | Topics | Why then |
| --- | --- | --- |
| **While building** | Secrets in video (4.3.3), very long recordings (1.3.8), who can publish (4.4), speed budgets (2.6.3), one glossary (5.4.2), languages (1.8) | They are part of the first release's quality. |
| **Before the QA team uses it** | What we do when the server is lost (3.4.2), email domain records (3.2.4), testing with people (5.5) | Real people start to depend on it. |
| **Before the hosted version is public** | Privacy law (7.2), terms and store rules (7.4), limits on free accounts, abuse and cost (3.5), a public status page (3.3.3), incident plan (4.5.2), self-hosting (3.6), user documentation (6.6), a lawyer's look at the name (6.1.2), launch (6.4), community (6.5), social images (6.2.3), dependency licenses (7.1.4), continuity (9.6) | Strangers' data and our reputation are at stake. |
| **Before we charge money** | Payments (8.2), cost per team (8.1.3), support (8.3), leaving (8.4) | We need to know that a paid plan earns more than it costs. |
| **Before we accept outside code** | Contributor terms (7.1.2) | Without them we could never change the license of that code. |
| **When there is demand** | Notifications (1.6.3), site owners' controls (4.3.4), record of views (4.3.5), captions (5.3.3), comparison pages (6.3.2), product measures (1.1.4) | They are useful, but nothing waits for them. |
