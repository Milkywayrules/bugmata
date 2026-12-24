# Operating model

- Status: [accepted](../../decisions/2026-12-23-crew-and-workflow.md). Section 8 lists the setup steps.
- Evidence: [deep-research-brief.md](deep-research-brief.md), with sources in [source-ledger.yaml](source-ledger.yaml).

## 1. The crew

Teams are split by what they need to know, not by job title. One builder owns a surface from code to tests, because handing a feature between "developer" and "tester" agents costs more than it gives.

```mermaid
flowchart TB
  O([Owner]) <--> C[Captain<br/>routes work, decides, reports]
  C --> P & B & S & W & G
  subgraph P[Product]
    Sari[Sari<br/>product and research]
  end
  subgraph B[Build]
    Bima[Bima<br/>browser extension]
    Dewi[Dewi<br/>web app, API and server]
    Kai[Kai<br/>CLI and report format]
  end
  subgraph S[Studio]
    Luna[Luna<br/>design and accessibility]
    Anya[Anya<br/>content, docs and website]
  end
  subgraph W[Growth]
    Rio[Rio<br/>social media and video]
    Maya[Maya<br/>sales and partnerships]
  end
  subgraph G[Guard]
    Vera[Vera<br/>code review]
    Zed[Zed<br/>security review]
    Nara[Nara<br/>tests the real product]
  end
  B <-. direct messages .-> S
  S <-. direct messages .-> W
  B <-. direct messages .-> G
  P <-. direct messages .-> B
```

| Member | Team | Owns | Personalities | Must never |
| --- | --- | --- | --- | --- |
| **Captain** | none | Routing, priorities, the decision log, reports to the owner | calm, direct | Build features itself |
| **Sari** | Product | Specs, acceptance checks, triage, research, what users say | curious, direct | Write product code |
| **Bima** | Build | The browser extension and its tests | playful, bold | Change the report format alone |
| **Dewi** | Build | Web app, API, database, deployment, and their tests | calm, precise | Release to production without the owner |
| **Kai** | Build | CLI, the report format, and their tests | precise, dry | Break an older format without a new number |
| **Luna** | Studio | Design system, UX, motion, visuals and code-made video, accessibility | warm, bold | Accept a design that fails contrast or keyboard checks |
| **Anya** | Studio | Interface text, docs, landing page, changelog, words for posts | warm, playful | Promise a feature that does not exist |
| **Rio** | Growth | Trend research, content plan, posts, short videos, results | playful, bold | Post without approval, or invent a user |
| **Maya** | Growth | Leads, outreach drafts, demo material, pricing page, follow-up | warm, direct | Contact anyone without approval, or offer a discount |
| **Vera** | Guard | Reviewing each change with fresh eyes | direct, curious | Edit the code it reviews |
| **Zed** | Guard | Security and privacy review of risky changes | calm, skeptical | Edit the code it reviews |
| **Nara** | Guard | Using the product on staging like a real QA person | curious, skeptical | Call something done without evidence |

Two roles wait until there is work for them:

| Role | Joins when |
| --- | --- |
| Operations | The hosted version opens to the public |
| Support | The first outside customers write to us |

### Growth starts before launch

An audience takes time to build, so research, a content plan and content about building the product start now. A separate marketing plan, also waiting for the owner's approval, decides channels, formats and goals.

- **Sales first:** the first paying teams come from conversations, so Maya's goals outrank Rio's content in the first eight weeks.
- **Many channels, one bank of posts:** Rio keeps finished posts ready ahead of the calendar and adapts each idea to the channels where it fits, as text with an attachment or as a short video with a caption. The owner approves posts from the bank in the console, many at once. Everything is generated, and the owner does not appear on camera.
- **Two languages:** every post appears in English and in Indonesian on the same account, including the words inside videos and pictures. The marketing plan says how.
- **Sounds like a person:** Anya, Rio and Maya load the `usetarsee-write-like-a-human` skill for every post, message and piece of app text. Indonesian is written from the idea, not translated from English. When the owner corrects a line, the member who wrote it adds the before and after to the skill. Posts do not announce AI help, and nobody denies it when asked.
- **Allowed routes only:** a post goes out through the platform's official API from our console, a posting service that the platform allows, the platform's own scheduler, or the owner's own hands. We never script a platform's website. Any automatic route may publish only the exact version that the owner approved, and a later edit cancels that approval. Until a channel can hold to that, the owner posts there. The crew cannot read the posting keys. A new posting service needs the owner's approval first, including its cost and the access it gets.
- **No automated replies or comments** on any network. A reply is drafted by the crew and approved like a post.
- **One console:** a private web app for approvals, the content calendar, publishing, results and the crew's work. GitHub stays the record of work, and the console shows a dated copy of it. The Captain refreshes that copy when an item changes stage or starts waiting for the owner. Only the owner's own click approves a post. The first version cannot enforce this, because any crew member can write to its data, so it is a rule the crew follows and the retrospective checks. No passwords or tokens go in the console's data or in this repository.
- **Content:** real demos, mascot stories, building in public, and posts from real users who agreed. A video that could pass for a real customer's says from the first second that our team made it. Other posts carry no such line, and use a platform's AI label where its rules ask for it. The owner picks every AI voice, and we use only sound that we own.
- **Never:** invented users, reviews or testimonials, bought followers, bulk cold messages, or contacts collected from GitHub. A customer quote needs that customer's signed statement. Fake reviews and testimonials are [banned in the US](https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials).
- **Approval:** the owner approves every post, many at once if they like, and posts stay at level 1. The crew picks a day within the plan. The owner approves each outreach message at first, then a weekly plan once the record is clean. Anything under the owner's own name stays at level 1.
- **Written by a person:** some communities ban generated text or AI projects. The crew checks the rules of each place first. Where they ask for a person, it supplies facts only, and the owner writes and posts. The marketing plan lists Reddit, Product Hunt and Hacker News here.
- **Accounts:** the owner creates them. Where nothing can post for us, the crew hands over finished posts.
- **Measures:** visits, sign-ups, and conversations with real prospects, not likes.

```mermaid
flowchart LR
  A[Trend or question] --> B[Rio drafts] --> C[Anya and Luna polish] --> D[Fact check by Sari]
  D --> E{Owner approves}
  E -- yes --> F[Posted] --> G[Results] --> A
  E -- changes --> B
  F --> H[Interested person] --> I[Maya follows up]
```

### Growing in stages

One writer first, more when the boundaries between surfaces are real. We are in stage 2.

| Stage | Writing at the same time | Moves on when |
| --- | --- | --- |
| 0. Research | Research, design and content only | The owner approves the proposals |
| 1. Foundation | One builder: repository layout, report format, API contract | The contract is merged and has tests |
| 2. First release | Three builders, one per surface, with Studio and Guard beside them | The owner's QA team uses it |
| 3. After | As many as review and testing keep up with | |

### Role plus personality

```mermaid
flowchart LR
  R[Role<br/>scope, tools, checklist,<br/>what it hands over] --> M((Anya))
  P1[Personality: warm] --> M
  P2[Personality: playful] --> M
  M --> F[.claude/agents/anya.md]
```

The **role** holds everything that affects quality. The **personality** is at most three lines about tone. Studies disagree on whether personality helps, so it stays out of the steps for judging and verifying. Reviewers have a tone too, and their files say that it never changes what they check or decide.

```text
crew/
  roles/writer.md            scope, tools, checklist, handover format
  personalities/warm.md      three lines about tone
  roster.json                anya = writer + warm + playful, team studio
.claude/agents/anya.md       built from the three above by scripts/build-crew.mjs
```

`scripts/check.sh` fails when a built file does not match its parts. Swapping a personality is then a one-word change in `roster.json`. It starts with nine personalities: calm, direct, curious, playful, warm, bold, precise, skeptical and dry.

## 2. How they work in parallel and talk

A **thread** is one running session. A **crew member** is a definition that a thread loads. The thread is the team at work: its lead takes the role that owns the task and calls other members as helpers.

| Path | Works here? | How we know |
| --- | --- | --- |
| Thread to thread, directly | Yes, both ways | Tested: another thread received a message and answered |
| Thread to captain | Yes | Tested |
| Many helpers at once inside a thread | Yes | Tested with four at a time |
| Helper to helper inside a thread | No. The lead passes it on | Tested: helpers have no tool for it |
| A helper starting its own helpers | No | Tested: the environment sets the depth to 1 |
| Reusing a helper with its memory of earlier work | No. Each call starts fresh | The tool states it |
| A crew file added during a session | Not until a new thread starts | Tested |
| Crew files loading in new threads | Yes | Tested: a new thread listed all 11 members by name |
| Claude Code agent teams | Not used | Experimental, off by default, not confirmed in cloud sessions, and it drops a member's preloaded skills |

So two members who need a real conversation each get their own thread. Chat is for speed and GitHub is the record: anything another member relies on is written in the issue or the pull request.

Members message each other directly for three things: a contract between surfaces is changing, one is blocked by the other, or a question only the other can answer. Everything else is read from the issue.

Rules that keep parallel work from colliding:

- One task, one thread, one branch, one pull request.
- Each folder has one owner. Someone else who needs a change there asks the owner of that folder.
- Shared contracts (report format, API) change first, alone, in their own pull request.

## 3. Workflow: continuous flow

No sprints, estimates or standups. Work is pulled when there is room for it. We limit what waits on people, because agents are fast and attention is not.

```mermaid
flowchart LR
  subgraph Discover
    I[Idea or finding] --> S[Shaped task]
  end
  subgraph Build
    S --> W[Build and test] --> R[Review] --> T[Staging check]
  end
  subgraph Learn
    T --> U[Real use] --> L[Lesson or new idea]
  end
  L --> I
```

The three lanes run all the time, side by side. Nothing waits for a phase to end.

| Limit | Value | Why |
| --- | --- | --- |
| Outcomes in progress | 1, then 2 when flow is steady | Finishing beats starting |
| Tasks in progress per builder | 1 | Avoids half-finished work |
| Pull requests waiting for review | 3. At 3, builders help clear them | Review is the usual bottleneck |
| Decisions waiting for the owner | 3. Others are decided or parked | Protects the owner's time |

Nothing on the platform enforces these limits. The captain follows them.

A change is not finished while another place still says the old thing. Whoever changes a rule, number, name or process runs the `usetarsee-align` skill in the same pull request, before the review. A helper only reports what it finds, and the lead edits. It walks a fixed map of docs, skills, roles, code, GitHub and the console, and the pull request lists a verdict for each area. `scripts/check.sh` fails when a new folder is missing from the map.

An **outcome** is a GitHub milestone, such as "QA can capture and share a bug". A **task** is an issue that fits one pull request. A **spec** is written only when the work is risky, changes a contract, or needs more than about three tasks, and it fits on one page.

### What the owner sees

- Decision cards, with a recommendation, one question each.
- A short digest when something changed: what shipped, what is waiting, what we learned.
- A demo for each finished outcome: a recording or a staging link, not code.

### Measures

Time from start to staging, age of open work, how often a change had to be undone, and how many mistakes came back. Token use is noted per outcome.

## 4. State machines

GitHub holds the state, in the status field of each issue. Reading and changing it through the REST API works, which we tested. It is a preview, so labels are the fallback if it goes away. `blocked`, `needs-owner`, `risky` and `P0` to `P3` are labels on top of a state, not states.

```bash
gh api -X PATCH repos/<owner>/<repo>/issues/<number> -f status="In progress"
```

The statuses are Backlog, Todo, In progress, In review, Done, Not planned and Duplicate.

### Work item

```mermaid
stateDiagram-v2
  [*] --> Backlog: idea or finding
  Backlog --> Todo: shaped, with acceptance checks and nothing blocking
  Backlog --> NotPlanned: rejected, with a reason
  Backlog --> Duplicate
  Todo --> InProgress: captain assigns a thread
  InProgress --> InReview: pull request ready, ci green
  InProgress --> Todo: thread stopped, notes left in the issue
  InReview --> InProgress: changes needed
  InReview --> Done: merged and checked on staging
  Done --> InProgress: staging check fails, or it comes back
  Done --> [*]
```

Only the captain assigns, because GitHub has no way to claim an issue safely when two threads try at once.

### Bug

```mermaid
stateDiagram-v2
  [*] --> Triage
  Triage --> Private: security problem
  Triage --> NeedsInfo: cannot be reproduced yet
  NeedsInfo --> Triage: answer arrives
  NeedsInfo --> Closed: no answer in 14 days
  Triage --> Closed: duplicate or intended
  Triage --> Accepted: priority set
  Accepted --> Reproduced: a failing test exists
  Accepted --> NeedsInfo: reproduction fails
  Reproduced --> Fixing
  Fixing --> InReview
  InReview --> Fixing: changes needed
  InReview --> OnStaging: merged
  OnStaging --> Fixing: still broken
  OnStaging --> Closed: confirmed by Nara or the reporter
  Closed --> Triage: it comes back
  Private --> Accepted: handled in a private advisory
```

| Priority | Meaning | What happens |
| --- | --- | --- |
| P0 | Data loss, a leak, or production is down | Everything else pauses and an incident starts |
| P1 | The main loop is broken with no way around it | Next task for the owner of that surface |
| P2 | Broken, but there is a way around it | Normal queue |
| P3 | Small or cosmetic | Fixed together with nearby work |

### Review

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Checks: marked ready
  Checks --> Draft: ci fails
  Checks --> OneReview: normal change
  Checks --> TwoReviews: risky change
  OneReview --> Merged: no blocking finding
  OneReview --> Fixes
  TwoReviews --> Merged: no blocking finding
  TwoReviews --> Fixes
  Fixes --> Recheck: only the fixes are read again
  Recheck --> Merged
  Recheck --> CaptainDecides: still disputed after the second round
  CaptainDecides --> Fixes
  CaptainDecides --> Merged
  CaptainDecides --> Closed
  Merged --> [*]
```

A change is **risky** when it touches sign-in, permissions, captured data, payments, database migrations, extension permissions, the report format, CI, or the crew's own rules. Vera and Zed then review it separately, without seeing each other's notes.

A review is one fresh pair of eyes, not proof. In the study we rely on, one pass missed almost half of the planted errors. Tests and Nara's check on staging are separate gates for that reason.

An edit after the last review round, even one sentence, is read by a reviewer before the merge. Only that edit is read.

All threads use the same GitHub account, so a "reviewed" mark is a record that a review happened. It cannot prove who did it. CI is the only real gate. A pull request can still change the checks themselves, so changes to `scripts/` and `.github/` count as risky.

### Release

```mermaid
stateDiagram-v2
  [*] --> Candidate: release pull request
  Candidate --> OnStaging
  OnStaging --> Candidate: a check fails
  OnStaging --> OwnerApproval: Nara's checks pass
  OwnerApproval --> Candidate: owner asks for changes
  OwnerApproval --> Production: owner approves
  OwnerApproval --> StoreReview: extension
  StoreReview --> Production: store accepts
  StoreReview --> Candidate: store rejects
  Production --> Healthy: watched, no alarms
  Production --> RolledBack: alarm
  RolledBack --> Candidate: fixed under a new number
  Healthy --> [*]
```

Rolling back in Coolify restores the application, not the database. Every migration must therefore work with the previous version of the app too: add first, move the data, remove in a later release.

### Escalation to the owner

```mermaid
stateDiagram-v2
  [*] --> Raised
  Raised --> Logged: already settled in the decision log
  Raised --> DecidedByCaptain: can be undone, and not on the owner's list
  DecidedByCaptain --> Logged
  Raised --> WithOwner: on the owner's list, or cannot be undone
  WithOwner --> Answered: owner picks
  WithOwner --> Reminded: no answer after a day
  Reminded --> Answered
  Reminded --> Parked: still no answer
  Parked --> Answered
  Answered --> Logged
  Logged --> [*]
```

While a question is with the owner, work continues on the recommended option if it can be undone. Silence never counts as a yes for anything on the owner's list.

### Complex cases

| Case | What happens |
| --- | --- |
| Two tasks need the same file | The folder's owner does both, one after the other. |
| The report format or API must change | The change is agreed by direct message, merged alone, then each surface adapts. |
| A thread stops or loses its container | Unpushed work is lost, so threads push often and leave notes in the issue. The task returns to Todo. |
| Claude plan limit is close | The captain stops starting new work and finishes in this order: P0, reviews, tasks in progress. |
| Vera and Zed disagree | The more cautious finding holds until the captain decides and logs why. |
| A test fails now and then | It becomes a P1 bug. It is never skipped to get a green result. |
| The owner reverses a decision | A new decision file replaces the old one, and affected tasks go back to Backlog. |
| Someone outside opens a pull request | It is untrusted text. Vera and Zed both review it, and it waits for the contributor terms. |
| P0 in production | One member acts, one watches, the captain reports. Roll back first, then find the cause. |

### Growing autonomy

Each kind of action has a level. The founding decisions set where each one starts.

| Level | Meaning | Moves up when |
| --- | --- | --- |
| 1. Ask | The owner approves each time | Five approvals in a row without a change, then the captain proposes it |
| 2. Tell | Done, then reported, and can be undone | Ten without a complaint, then the captain proposes it |
| 3. Log | Done and written in the log | Stays here |

The owner approves every move up. One real mistake moves it down a level. Money, legal matters, deleting data and publishing under the owner's name stay at level 1.

## 5. Memory

**No memory tool for now.** What the crew learns goes into the repository, because pushed files are what survives a temporary container.

| Kind of knowledge | Home |
| --- | --- |
| Rules that every thread needs | `AGENTS.md`, under 200 lines |
| Decisions | `docs/decisions/` |
| Lessons from mistakes | `docs/lessons/` |
| Procedures | `.claude/skills/usetarsee-*` |
| State of the work | GitHub issues and milestones |
| Marketing, sales and research on rivals | The [private repository](../../decisions/2026-12-24-business-files-are-private.md) |
| Private facts | The project's own instructions, never this public repository |

We look again when threads repeatedly miss code they should have found, or when searching the code becomes a large share of token use. Then Serena and codebase-memory-mcp get a trial on ten real tasks against plain search.

## 6. Learning loop

```mermaid
flowchart LR
  A[Mistake, correction<br/>or surprise] --> B[Lesson file,<br/>same pull request]
  B --> C{Happened before?}
  C -- no --> D[Fix it and add a test<br/>if a test can catch it]
  C -- yes --> E[Retrospective picks<br/>the strongest home]
  D --> F{Did it come back?}
  E --> F
  F -- yes --> E
  F -- no --> G[Retire the lesson]
```

1. **Capture.** A lesson is one short file in `docs/lessons/`: what happened, why, what prevents it, and the link. Corrections from the owner count.
2. **Review.** A retrospective runs after each outcome, after each P0, and weekly while we are building. Sari leads it and did not write the code.
3. **Place.** The lesson goes to the first home in this list that fits:

| Order | Home | When |
| --- | --- | --- |
| 1 | Code or types that make the mistake impossible | The design allowed it |
| 2 | A test or a CI check | A machine can detect it |
| 3 | A git hook or script | It must be caught before a push |
| 4 | A skill | It is a procedure with several steps |
| 5 | A crew role | Only one member needs it |
| 6 | A line in `AGENTS.md` | Everyone needs it, and nothing above fits |
| 7 | Documentation | People need it, and agents rarely do |

4. **Check.** The next retrospective asks whether the mistake came back. If it did, the lesson moves up the list. If a test now covers it, the written rule is deleted.

Guards against making things worse:

- A new skill or rule is tried on a real task by someone who did not write it. In one benchmark, skills that agents wrote for themselves made results worse, while curated ones helped.
- Lessons come only from reviewed pull requests, never straight from an issue, a web page or an outside contributor. This repository is public, and planted instructions are a known attack.
- Changes to `AGENTS.md`, `.claude/`, `crew/` and CI count as risky changes and get two reviews.
- `AGENTS.md` has a fixed budget: to add a line at the limit, remove one.

## 7. Versioning

[docs/versioning.md](../../versioning.md) already sets the three levels, and the research supports it. This closes its two open points.

- **How plans relate to work.** One milestone is one outcome. Its issues are the tasks. It closes with the product release that delivers it. The roadmap is the ordered list of milestones and has no version number.
- **Specs** carry a status instead of a number: `draft`, `accepted`, `shipped` or `replaced by`. Decisions already do.
- **Release tool: release-please**, on trial. It keeps a separate version for each part and collects each release in one pull request, which suits an owner who approves releases. It documents updating a version inside a JSON file such as the extension's manifest. Two things must still be shown to work: CI runs on its pull requests without a risky long-lived token, and its tags can match `app@X.Y.Z`. If not, we use Changesets.

## 8. Setup after approval

1. Create roles, personalities, the roster and the build script. Test that a new thread loads them.
2. Turn on protection for `main`: pull request required, 0 required approvals, required check `ci`. One required approval would block every merge, because an author cannot approve their own pull request and all threads share one account. Sessions cannot create it, so the owner imports [main.json](../../../.github/rulesets/main.json) in the repository's rule settings.
3. Create the labels and the first milestones, and test changing a status through the API.
4. Add `docs/lessons/` with a template and the first lessons.
5. Run one small real task through the whole flow, then hold the first retrospective.
