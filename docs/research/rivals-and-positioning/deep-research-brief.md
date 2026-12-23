# Rivals, features and positioning

- Question: does anyone already own the loop "QA captures, an engineer or AI fixes, QA confirms", and what should we build first?
- Depth: standard, public sources only, searched in English, Indonesian and Chinese
- Date: 2026-12-23
- Status: research. The owner decides on the recommendation; nothing here is an accepted decision.
- Sources: [source-ledger.yaml](source-ledger.yaml)

## answer

**The loop is not new, but nobody we found offers all of it as an open source product for teams.** Capturing a bug, handing it to AI, turning it into a test and asking a person to confirm all exist today, in different products [S1][S5][S6][S7][S8][S9][S10].

So "capture bugs for AI" is a weak message. The stronger one is about what happens after the fix: **the person who found the bug decides when it is fixed**, whether an engineer or an AI fixed it.

```mermaid
flowchart LR
  A[QA captures] --> B[Engineer or AI<br/>reproduces]
  B --> C[Engineer or AI<br/>fixes]
  C --> D[Hands over proof:<br/>before and after]
  D --> E{QA compares with<br/>the original capture}
  E -->|fixed| F[Closed]
  E -->|still broken| B
```

- **Build first:** capture in Chrome and Firefox, a web app with the confirm screen, and a CLI.
- **Test before building reproduction tests into the product:** turn 20 old, already fixed bugs into failing tests. This is the riskiest assumption.
- **CLI or MCP:** the CLI is enough for the first release. A small read-only MCP server can follow.
- **Reverse engineering tool:** not needed.

## reasoning

### Who does what today

"Not found" means that the public pages we read don't mention it. We tried none of these products.

| Product | Capture | Test from the capture | AI connection | A person must confirm | Self-hosted team app | Firefox | License |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Astra Test [S8] | Yes | Not found | MCP | Yes | No | Not found | Closed; MCP server open |
| QA Runbook [S9] | Test checklists | Not found | MCP | Yes | Not found | Not found | Not stated |
| TraceBug [S5] | Yes | Yes | MCP | Optional | No, works on one machine | Yes | MIT |
| Piwi [S6] | Yes | Yes | MCP | Not found | Yes | Yes | FSL-1.1-MIT (source available) |
| Jam [S1][S2] | Yes | By the agent | MCP and CLI | Optional | No | No | Closed |
| Repro [S10] | Yes | Not found | MCP | Not found | Not found | Not found | Not stated |
| yo-bug [S7] | On one machine | Not found | MCP | Yes | No | No extension | MIT |
| Crikket [S12][S13] | Yes | Not found | None | Not found | Yes | No | AGPL-3.0 |
| Clipy [S15] | Screen video | Not found | MCP and CLI | Not found | Local only | Not found | Apache-2.0 |
| ReproJs [S16] | Widget and tester extension | Not found | Not found | Not found | Yes | No, Chrome only | MIT |

The closest rivals each miss something different:

- **Jam** lets an agent record its fix and link it to the original report, but the reviewer can be "a person or an agent" [S1].
- **TraceBug** replays the steps after a fix and says "Verified" or "Still failing", on one person's machine [S5].
- **Astra Test** and **QA Runbook** keep the final word with a person, but neither is an open source product that a team can host itself [S8][S9].
- **Piwi** has capture, tests and self-hosting. It is built around automated test results, and we found no step where the reporter confirms [S6].

**The strongest case against us:** the confirm step is one feature, and any of these products could add it. The protection has to come from doing the whole loop well, being open and self-hosted, and serving engineers and AI equally.

### Is the problem real?

One developer describes 13 rounds of "fixed" for the same bug: "Every time, Claude said it was fixed. It wasn't." [S17] That is strong as a story and thin as evidence. We found no QA person saying it first-hand.

### The riskiest assumption

In a study of 667 real web bug reports, scripts written in one go worked for 1 to 5% of the bugs. A general browser agent reached 31 to 41%, and the study's own agent about 50% [S18]. Another study links reproduction scripts to a higher chance that an AI resolves the bug, while written steps add little [S19].

Our captures hold more detail than a written report, so they may do better. Nobody has shown by how much. Hence the test:

| Result on 20 old bugs | What it means |
| --- | --- |
| 14 or more become a test that fails on the broken build and passes on the fixed one | Reproduction tests are the core of the product |
| 8 to 13 | Reproduction tests help, and people do part of the work |
| Fewer than 8 | Leave reproduction tests out and sell the confirm step |

The thresholds are our judgment, not an industry standard. The 20 bugs should include some behind a login, some that depend on data and some about timing.

### Features to add, adapt or drop

| Feature | Seen in | Call | Release |
| --- | --- | --- | --- |
| Screenshot with drawing and blur | Jam, Crikket | Add | 1 |
| Tab, window or screen video with microphone | Jam, Clipy | Add | 1 |
| Console, network, clicks and device details | Jam, Crikket | Add | 1 |
| Written steps made from clicks | Jam, TraceBug | Add | 1 |
| Secrets removed before upload | Jam, TraceBug | Adapt: on by default, and QA sees what was removed | 1 |
| Firefox extension | TraceBug, Piwi | Add | 1 |
| Share links | Jam | Adapt: private by default | 1 |
| Workspaces, roles, comments, assignee | Jam, Crikket | Add: an engineer or an AI can take a report | 1 |
| Report as short, versioned text | Clipy, Jam | Adapt | 1 |
| Draft test made from the capture | TraceBug, Jam | Adapt: it must be shown to fail first | 1 |
| Before and after recordings by the fixer | Jam | Adapt: shown beside QA's own capture | 1 |
| A verdict that only a person can give | Astra Test, QA Runbook, yo-bug | Adapt: the core of the product | 1 |
| Labels that separate what the fixer claims from what was checked | Clipy | Adapt | 1 |
| Automatic expiry | OpenReplay Spot | Add | 1 |
| Instant replay: the last moments before the bug, always on | Jam, ReproJs | Add | 2 |
| Telegram first, then Slack and webhooks | Jam (Slack) | Add | 2 |
| GitHub, Jira and Linear | Jam | Add | 2 |
| Small read-only MCP server | Most rivals | Add | 2 |
| Recording link that needs no installation | Jam | Add | 3 |
| Widget for customers | Crikket, ReproJs | Add | 3 |
| Backend logs, single sign-on, audit log | Jam | Add | 3 |
| AI titles and summaries on our bill | Jam | Drop: the user's own agent can do it | - |
| Mac and iOS apps, camera bubble | Jam, Clipy | Drop for now | - |
| Voice-over, demo videos, emoji reactions | Jam, Clipy | Drop | - |

A test counts as a reproduction only after it fails on the broken build for the reason that QA saw. An engineer may hand over a recording instead of a test.

### CLI, MCP and the reverse engineering tool

- In one benchmark, the same GitHub task used 1,421 input tokens with a CLI, 3,315 with a skill and 59,417 with a full MCP server [S20]. Claude Code's guide also prefers CLI tools when they exist [S21].
- ChatGPT on the web connects to outside tools only through remote MCP servers [S22]. MCP is therefore about reach, not quality.
- Both should sit on one API, so that adding MCP later is cheap.
- REA inspects how existing apps work [S23]. We need to know what rivals offer, and their public docs already say that.

### What rivals charge

| Product | Price | Counted by |
| --- | --- | --- |
| Crikket [S14] | $25 a month up to 15 people, $49 unlimited | Workspace |
| Marker.io, according to Crikket [S13] | $149 a month for 15 people | Workspace |
| Jam [S3] | $14 a month, billed yearly; free for 30 Jams a month | Person who creates reports |
| Repro [S11] | $29 a month; free for 25 recordings a month | User |
| Astra Test [S8] | From $19 a month | Plan |

A price per person works against this loop, because the loop needs QA, engineers and AI in the same place.

### Legal limits

This is research, not legal advice.

- **Jam:** read public pages only. Its terms ban trying to obtain "source code, underlying ideas", as well as crawling and scraping [S4]. Nobody on this project studies it from inside an account.
- **Crikket (AGPL-3.0):** read and learn, but don't copy code [S12]. We could never offer the copied part under another license.
- **ReproJs, TraceBug (MIT) and Clipy (Apache-2.0):** code can be reused if the notices stay [S5][S15][S16].
- **Outside contributors:** by default GitHub gives a project their code only under the project's own license [S24]. Keeping other licensing options open needs a contributor agreement before the first outside contribution.
- **Extension stores:** one narrow purpose, the fewest permissions, and no collection of browsing that the user did not start [S25]. New Firefox extensions must use the built-in consent screen [S26].

### Launch message

Two Show HN posts that used "open source alternative to Jam" got 2 and 3 points, while Jam's own story got 886 [S27]. Lead with the problem instead: "AI said it was fixed. It wasn't."

## confidence

**Overall headline: 69/100** (market-competitive pack, ceiling 80). All claims are weighted equally.

| Code | Axis | What it measures |
| --- | --- | --- |
| SQ | Source Quality | Authority and tier of sources (T0 to T3) |
| EC | Evidence Convergence | Independent sources agreeing |
| CG | Claim Grounding | How well excerpts support the claim |
| CO | Coverage | Scope, geography, time and alternatives explored |
| VR | Verification Rigor | Fetch success, ledger quality and recency |

Scores are structured estimates, not statistical certainty. C4 is capped at 50 because it rests on a single forum-type source.

| ID | Claim | SQ | EC | CG | CO | VR | Headline | Weakest axis |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | Every step of the loop (capture, reproduce, fix, confirm) already exists in at least one product | 80 | 85 | 82 | 75 | 80 | **80** | CO: public pages only, and no product was tried |
| C2 | No open source, self-hostable team product was found that has the whole loop with a verdict only a person can give | 72 | 60 | 60 | 60 | 65 | **63** | EC: this is a claim about absence, so one missed product breaks it |
| C3 | Firefox is open ground compared with Jam, but not empty: TraceBug and Piwi support it | 82 | 80 | 90 | 75 | 82 | **80** | CO: other rivals' Firefox support was not checked one by one |
| C4 | Developers complain that AI reports a bug as fixed when it is not | 35 | 30 | 85 | 25 | 65 | **47** | CO: one detailed first-hand report from a developer, and none from QA |
| C5 | Turning a written web bug report into a working reproduction is unreliable today | 78 | 60 | 85 | 60 | 75 | **71** | EC: one preprint on four applications; captures were not tested |
| C6 | A CLI costs an AI agent less context than MCP, but only MCP reaches ChatGPT on the web | 82 | 72 | 88 | 65 | 82 | **77** | CO: the numbers come from one task |
| C7 | Rivals charge either per person who reports, from $14, or a flat price per workspace, from $25 | 65 | 70 | 88 | 65 | 80 | **73** | SQ: pricing pages change without notice; the Marker.io price comes from Crikket's page |
| C8 | Public pages may be studied, AGPL code may not be copied into a product that wants other licensing options, and both extension stores limit data collection | 90 | 75 | 75 | 65 | 82 | **77** | CO: not legal advice; Indonesian law was not reviewed |
| C9 | A reverse engineering tool is not needed for this product | 65 | 50 | 60 | 65 | 70 | **62** | EC: mostly judgment, based on what the tool does |
| C10 | "Open source Jam alternative" has been a weak launch message on Hacker News | 70 | 50 | 70 | 45 | 82 | **63** | CO: two launches on one site; timing and reach also matter |

## conflicts

- **Is the confirm step an edge?** Jam accepts an agent as the reviewer [S1], while Astra Test and QA Runbook insist on a person [S8][S9]. The market has not settled on one answer. Our choice of a person is a bet, not a proven need.
- **Is MCP worth it?** The token numbers favor a CLI [S20][S21], yet almost every rival ships MCP and ChatGPT needs it [S22]. Both are true: one is about cost, the other about reach.

## unverified

- Rival features come from the rivals' own pages. Nobody ran the products.
- Whether QA people share the "it was not fixed" complaint. We found developers only.
- How popular Clipy is. Counts from different places disagree.
- Reddit, Kaskus and Zhihu: no threads were read, because search or access did not work.
- Posts on X, Threads, Instagram, TikTok and Facebook that need a login were skipped on purpose.
- How Indonesian QA teams report bugs today. The hints we found were too weak to cite.
- Automatic expiry in OpenReplay Spot, and the Jam features in the table that have no citation, were read by one research pass and not checked again.

## references

- [S1] Jam, "Prove a fix," <https://jam.dev/docs/prove-a-fix.md> (accessed 2026-12-23).
- [S2] Jam, "Browser support," <https://jam.dev/docs/browser-support.md> (accessed 2026-12-23).
- [S3] Jam, "Pricing," <https://jam.dev/pricing> (accessed 2026-12-23).
- [S4] Jam, "Terms of service," 2026-09-25, <https://jam.dev/legal/terms> (accessed 2026-12-23).
- [S5] prashantsinghmangat, "TraceBug," <https://github.com/prashantsinghmangat/tracebug-ai> (accessed 2026-12-23).
- [S6] PiwiTests, "Piwi," <https://github.com/PiwiTests/platform> (accessed 2026-12-23).
- [S7] WYYkerwin, "yo-bug," <https://github.com/WYYkerwin/yo-bug> (accessed 2026-12-23).
- [S8] Astra Test, "Astra Test," <https://astratest.dev> (accessed 2026-12-23).
- [S9] QA Runbook, Cursor forum, "QA Runbook over MCP," 2026-10-02, <https://forum.cursor.com/t/qa-runbook-over-mcp-cursor-reads-tester-reported-bugs-fixes-them-and-sends-them-back-for-a-human-retest/173601> (accessed 2026-12-23).
- [S10] Repro, "Repro," <https://repro.dev/> (accessed 2026-12-23).
- [S11] Repro, "Pricing," <https://repro.dev/pricing> (accessed 2026-12-23).
- [S12] redpangilinan, "Crikket," <https://github.com/redpangilinan/crikket> (accessed 2026-12-23).
- [S13] Crikket, "Comparison," <https://crikket.io/docs/comparison> (accessed 2026-12-23).
- [S14] Crikket, "Pricing," <https://crikket.io/pricing> (accessed 2026-12-23).
- [S15] clipy-recorder, "Clipy," <https://github.com/clipy-recorder/clipy> (accessed 2026-12-23).
- [S16] Ripwords, "ReproJs," <https://github.com/Ripwords/ReproJs> (accessed 2026-12-23).
- [S17] GitHub user, claude-code issue tracker, "Claude kept saying 'fixed' without checking," <https://github.com/anthropics/claude-code/issues/80950> (accessed 2026-12-23).
- [S18] arXiv preprint 2608.03598, "From Bug Reports to Browser-Executable Procedures: An LLM-Driven Agent for Web GUI Bug Reproduction," 2026-08, <https://arxiv.org/pdf/2608.03598v1> (accessed 2026-12-23).
- [S19] arXiv preprint 2607.07593, abstract page, "What Makes a Good Bug Report for an AI Agent?," 2026-07, <https://huggingface.co/papers/2607.07593> (accessed 2026-12-23).
- [S20] OpenRouter, "MCP vs CLI vs skills," <https://openrouter.ai/blog/insights/mcp-vs-cli-vs-skills> (accessed 2026-12-23).
- [S21] Anthropic, "Manage costs effectively," <https://code.claude.com/docs/en/costs> (accessed 2026-12-23).
- [S22] OpenAI, "Connecting custom MCP servers in ChatGPT," <https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt> (accessed 2026-12-23).
- [S23] morluto, "REA," <https://github.com/morluto/rea> (accessed 2026-12-23).
- [S24] GitHub, "GitHub Terms of Service, section D.6," <https://docs.github.com/en/site-policy/github-terms/github-terms-of-service> (accessed 2026-12-23).
- [S25] Google, "Chrome Web Store program policies," <https://developer.chrome.com/docs/webstore/program-policies/policies> (accessed 2026-12-23).
- [S26] Mozilla, "Firefox built-in consent for data collection," <https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/> (accessed 2026-12-23).
- [S27] Hacker News search, "Hacker News stories that match jam.dev," <https://hn.algolia.com/api/v1/search?query=jam.dev&tags=story> (accessed 2026-12-23).

## recommendation

1. **Position** the product on the confirm step: the person who found the bug decides when it is fixed.
2. **Run the 20-bug test** before building reproduction tests into the product. Interview QA people during the same test, because their voice is the biggest gap in this report.
3. **Scope release 1** to the smallest whole loop: capture in two browsers, the web app with the confirm screen, and the CLI.
4. **Try the open source rivals** (TraceBug, Piwi, Crikket, ReproJs) before designing the confirm screen.
5. **Prepare a contributor agreement** before accepting outside code.

```mermaid
flowchart TB
  T[Test: 20 old bugs] -->|result sets the role of reproduction tests| R1[Release 1: the whole loop<br/>capture, confirm screen, CLI]
  R1 -->|a QA team prefers it to today's way| R2[Release 2: reach<br/>instant replay, Telegram, issue trackers, small MCP]
  R2 -->|teams pay for the hosted version| R3[Release 3: scale<br/>customer widget, single sign-on, reproduction tests run by us]
```
