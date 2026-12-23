# Stack, capture, security and hosting

Research date: 2026-12-23. Status: **proposal, waiting for the owner's approval.** Topics: 1.1.3, 1.5.3, 2, 3, 4 and 7.1.3 in the [topic tree](../../topic-tree.md).

Related: [report format](report-format.md) · [AI reproduction experiment](ai-reproduction-experiment.md) · [source ledger](source-ledger.yaml)

Settings: `standard-research` · `public-extended` sources · English, Indonesian and Chinese searches · report in English.

"**Tested**" marks what we ran ourselves on 2026-12-23. `[S…]` marks a source. Anything with neither is our judgment.

## answer

Build one TypeScript monorepo with a static web app, a separate API, a background worker, a browser extension and a CLI. Use PostgreSQL for both data and jobs. Run everything on Bun. Record **events** from the moment QA presses Start, and video only when QA asks for it. Mask secrets in the page before anything is stored or sent. Give the person or AI who fixes the bug the same small, clearly labelled report.

```mermaid
flowchart LR
  subgraph Browser
    X[Extension<br/>captures and masks]
    W[Web app<br/>static files]
  end
  subgraph Fixer[Human engineer or AI]
    C[CLI]
  end
  subgraph Server[Our server, managed by Coolify]
    A[API]
    J[Worker<br/>expiry, email, clean-up]
    P[(PostgreSQL<br/>data and job queue)]
  end
  O[(Object storage<br/>R2 or any S3 service)]
  M[Email<br/>Resend or any SMTP]
  X -- report --> A
  X -- signed upload --> O
  W --> A
  C --> A
  A --> P
  J --> P
  J --> O
  J --> M
  W -- short-lived link --> O
```

| Layer | Pick | Next best | What would change it |
| --- | --- | --- | --- |
| Repository | Bun workspaces, no task runner | Turborepo | CI takes more than about 5 minutes |
| Runtime and language | Bun 1.4.5, TypeScript 7.1 | Node 26 | A crash, leak or missing Node feature that we can't work around |
| API | Hono 4.13, OpenAPI from Zod, generated client | Fastify | We move to Hono 5 after it has settled |
| Web app | Vite 8, React 19, TanStack Router | React Router | Public pages that need server rendering |
| Interface | shadcn/ui on Base UI, Tailwind CSS 4, Storybook 10 | Storybook 11 | It has settled |
| Extension | WXT, Manifest V3 in both browsers, `@rrweb/record` | Plain Vite | WXT stops being maintained |
| Database | PostgreSQL 18, Drizzle 0.45 in its SQL style | Kysely | Drizzle 1.0 is too costly to adopt |
| Jobs | pg-boss, no Redis | graphile-worker | Far more jobs than we expect |
| Sign-in | Better Auth, email code only | A small service of our own | New serious flaws in the parts we use |
| CLI | TypeScript on npm, built with Bun, runs on Node or Bun | A single binary | Many users without Node |
| Tests | `bun test`, Playwright, axe | Vitest | A needed test tool does not work with it |
| Checks | Oxlint and Oxfmt | Biome | We want a single tool |

**Not used:** Redis, Next.js, NestJS, GraphQL, tRPC as the public API, Prisma, MinIO, Kubernetes, `chrome.debugger`, and MCP in the first release.

## reasoning

### Stack

- **We ran the main server parts together. Tested:** Hono, `@hono/zod-openapi`, Zod, the Orval client, Drizzle, pg-boss and Better Auth on Node 26 and PostgreSQL 18, type-checked with TypeScript 7.1. The same code ran on Hono 4.13 and Hono 5.
- **The owner chose Bun, and it passed every check we ran. Tested on Bun 1.4.5 and 1.5.0:** the API, row security, jobs and sign-in gave the same results as on Node. The web app, Storybook and both extension builds worked, and so did Playwright and a small CLI. A server image stopped cleanly.
- **Bun used less memory. Tested:** 20 clients read one report through the API for 40 seconds, once per runtime. Node 26 answered 2,872 requests a second and grew to 285 MB. Bun 1.4.5 answered 3,213 and stayed near 130 MB. This is one short run on one machine, not a benchmark.
- **We pin Bun 1.4.5.** Version 1.5.0 came out five days before our test [S59]. Bun has been written in Rust only since version 1.4, from August 2026 [S60], and its maker says that all 19 known regressions are fixed [S61].
- **The risks of Bun:** it has no stated support policy [S62], had three advisories rated high in October 2026 [S63] and is not fully compatible with Node [S60]. So we use Bun's own functions only where the server starts. Everything else stays standard code, which keeps a move to Node small. We have not run it for days, or under heavy load.
- **The CLI does not require Bun.** Bun builds it into one JavaScript file, which ran on Node 22 and on Bun. A single binary also worked on Linux, but took about 160 MB.
- **We still start on Hono 4.13.** Version 5 was 15 days old on the research date and sits in front of every request. The test shows that a later move should be small.
- **The interface parts work together. Tested:** shadcn's Base UI components built with Vite 8 and TypeScript 7.1, and ran in Storybook 10. A dialog opened, closed and returned focus by keyboard. Base UI is now shadcn's default [S47].
- **Node stays the fallback.** Node 26 is supported until 2029-04-30 [S46].
- **TypeScript 7.0 shipped without a compiler API [S48]**, which blocks `typescript-eslint`. We avoid that tool, so it does not affect us.
- **pg-boss creates a job inside the same database transaction as the data [S49].** A report and its expiry job then exist together or not at all. We would need Redis only for loads far above ours.
- **PostgreSQL 18 changed where its Docker image keeps data [S50].** A volume on the old path can lose data on redeploy, so the deployment guide must name the new one.
- **CLI first, MCP later.** One test found the CLI far cheaper in tokens [S52]. Another found that the cheaper option depends on the model [S51]. We choose the CLI because it also serves people and CI, not because of a cost claim. MCP can later be a thin layer over the same client.

Layout and licenses:

```text
apps/api         AGPL-3.0     API and worker, one image with two start commands
apps/web         AGPL-3.0     static web app
apps/extension   AGPL-3.0     Chrome and Firefox
packages/ui      AGPL-3.0     components and Storybook
packages/contract Apache-2.0  report format, API schema, generated client
packages/cli     Apache-2.0   imports only packages/contract
```

### License for shared code (7.1.3)

**Proposal: code shared by the app and the CLI is Apache-2.0 and lives in `packages/contract`.**

- Apache-2.0 code may go into a GPLv3 project, but not the other way round [S43], [S44]. AGPLv3 is the GPLv3's sister license, so we apply the same direction to it. That step is our reading.
- Formbricks does the same: an AGPL product with named packages under MIT [S45].
- CI fails when an Apache-2.0 package imports an AGPL-3.0 one.
- While the owner holds all the copyright, code can still move between the two. Once outsiders contribute, AGPL code may move only with their permission. The contributor terms (7.1.2) must be settled first.

This is not legal advice.

### Capture

```mermaid
flowchart TB
  P[Page under test] --> M[Page script<br/>console, errors, requests,<br/>clicks]
  M -- masked here --> B[Extension background]
  B --> R[(Kept on the device<br/>from Start until Submit)]
  R --> V{QA reviews<br/>and presses Submit}
  V -- yes --> U[Upload]
  V -- no --> D[Discarded]
  S[Screenshot] --> V
  Q[Video, only after Record] --> V
```

| Data | Chrome | Firefox |
| --- | --- | --- |
| Clicks, console, errors, requests | ✅ Tested in Chromium | ✅ Tested in release 162 |
| Page recording (not in release 1) | Capture tested in Chromium; playing it back is not tested | Capture tested in release 162; playing it back is not tested |
| Screenshot | ✅ | ✅ |
| Video of one tab | ✅ after a click on the extension [S5] | ❌ no tab capture [S6]; tab choice only in Nightly [S7] |
| Video of a window or screen | ✅ | ⚠️ without sound [S8], and other content may be visible |
| Video format | WebM, or MP4 in newer versions | WebM with VP8 only (tested) |

- **One codebase worked in both browsers. Tested:** the same WXT project captured steps, requests, an uncaught error and page changes in Chromium and in Firefox 162. The Chromium test page had a content security policy that blocked other sources.
- **Firefox records a window in release 1, by the owner's choice.** QA puts the page under test in its own window. **Tested:** Firefox 162 recorded 6 seconds of a shared screen as playable WebM, without sound. Choosing a single window in Firefox's own dialog was not tested. Firefox also did not tell the page whether a window or the whole screen was shared. So the extension must ask QA to pick one window, and show the video before upload.
- **Page recording is not in release 1, by the owner's choice.** It stores the page's changes from the moment QA presses Start. *Instant replay* uses the same recorder and keeps the last moments before a bug at all times. It stays in release 2, as [already accepted](../../decisions/2026-12-23-position-and-first-release.md#release-1).
- **Both need an isolated player**, which has not been built or tested. The parts of this brief about playing a page recording apply once we add one of them.
- **Jam works the same way:** its instant replay is a recording of page changes, not video [S12].
- **We avoid `chrome.debugger`.** It would see more, but it cannot be an optional permission [S3], and Chrome shows a warning bar that users can close only by ending the session [S4]. The report lists what we could not see.
- **Permission is asked per site.** `tabCapture` alone already warns about access to all websites [S2], so we ask for it at the first recording.
- **Page recording slows the page.** In Sentry's test on a heavy page, blocking time rose from 2,622 to 3,037 ms [S13]. We stop the page recording on pages that are too heavy and keep the rest.
- **No video conversion on the server.** Chrome's recordings lack an index for seeking, which copying the streams into a new file can fix without re-encoding [S11]. We plan to do that in the browser. This is not tested yet.
- **Store rules shape the build.** Firefox requires a data declaration [S9] and unmodified release versions of libraries [S10]. Chrome requires that collected data is strictly necessary [S40].

### Security

We treat every captured byte as hostile three times: in the viewer's browser, in the terminal and in front of the AI.

```mermaid
flowchart LR
  A[Untrusted page] -->|1 mask, then store| B[Extension]
  B -->|2 limit size and type| C[API and storage]
  C -->|3 no scripts, other origin| D[Viewer]
  C -->|4 labelled, limited, read-only| E[CLI and AI]
  C -->|5 check every object| F[Other workspaces]
```

| Risk | Defense in the first release |
| --- | --- |
| Passwords and tokens in a report | Header names come from an allowed list. Cookies are never read. Bodies are off. Typed values and address parameters are masked. If masking fails, nothing is uploaded |
| Secrets visible in video | Record one tab where the browser allows it. Cover known fields with **solid boxes**, because pixelated text has been recovered from video [S29]. QA reviews before upload. We say openly that video cannot be fully cleaned |
| A report that instructs the AI | See below |
| Harmful code in a page recording | The player runs in a sandbox without page scripts, on its own origin [S28]. rrweb's canvas replay stays off, because it led to a flaw in OpenPanel [S27] |
| Reading another workspace's report | One permission check for every object, and PostgreSQL row security behind it. The app must not connect as a superuser or an owner, because they bypass it [S35] |
| A hijacked extension or package | Signed uploads to the Chrome store [S39]. Delay for new package versions and blocked install scripts, as in pnpm [S38]. Bun has both too. **Tested:** its three-day delay blocked a newer Hono. 42 TanStack packages were compromised in May 2026 [S37], and we plan to use that family |
| Leaked share links | Private by default. Links are random, stored as a hash, expire and can be revoked |

The OWASP Top 10:2025 [S36] and ASVS level 2 for sign-in, access control, files and data protection are the checklist.

**A filter does not find names.** In release 1, typed values are masked and the names of clicked elements pass a filter for secrets. **Tested:** typed values stayed out of our reports, but a customer's name leaked through a button label. A filter for secrets would not catch that, so QA sees these names and can remove a step before upload.

**A page recording would need more.** rrweb masks only password fields by default [S1]. Masking all text is safest, but it hides wrong-text bugs. So all text would be masked by default, and a project owner could show it for a test site.

**Prompt injection cannot be solved in the report itself.** Labels work against simple attacks, but adaptive attacks beat them more than 95% of the time in one study [S25]. A security vendor reports 85% success against coding agents with planted error reports, without giving the number of trials [S24]. What holds up is to make sure that untrusted input cannot trigger important actions [S26]. Therefore:

1. Tokens read one project by default.
2. The CLI never runs steps from a report.
3. Reports from anonymous people do not exist in the first release.
4. A human QA member confirms every fix, in the web app. The server refuses this from every CLI token, because it cannot tell a person from an AI there.

We cannot make someone else's AI agent safe, and the documentation must say so.

### Sign-in

| Who | How |
| --- | --- |
| People | A 6-digit code by email |
| CLI on a computer | The browser opens, using the method for native apps [S33] |
| CLI in a cloud session | A project token that expires. A device code is the fallback, because the standard advises against it on the same device [S34] |
| Extension | The same browser method, with a token that can only create reports |
| Later | Passkeys, then Google and GitHub, linked only to a verified address |

- **Tested on Better Auth 1.7.31:** codes were stored hashed after we turned that on (the default is plain text [S31]). Of 8 simultaneous uses of one code, 1 succeeded. After 3 wrong tries, the right code was refused.
- **It has a long record of flaws**, including one in the email code plugin that was fixed before our version [S32]. That one needed the password reset flow, which we do not use. We pin the version, turn on few parts, block email changes at first and keep it behind our own small interface.
- NIST does not accept email for this purpose [S30]. The method is common, but an account is only as safe as its mailbox.

### Accounts, workspaces and plans

One person can pay for usetarsee without a company, and can later turn that same workspace into a team. This is a design that we have not built or tested.

| Thing | Rule |
| --- | --- |
| Account | One person and one verified email address. It never holds a plan |
| Workspace | Owns the projects, reports, members and the plan. Every new account gets one, with that person as its only member |
| Plan | Belongs to the workspace, never to a company. The payer is a person or a company, and a company name or tax number is optional |
| Limits | Read from the workspace's plan in one place in the API, so the first release can ship with a free plan only |

There is no "personal" type in the database. A personal workspace is a workspace with one member, so there is nothing to convert.

- **One person grows into a team.** The owner invites people and changes the plan. The workspace, projects, links and tokens keep their ids. Before the first invitation, the owner is told which existing projects the new member will see.
- **One person joins a company that already has a workspace.** They belong to both. They can move a project across if they may manage it in both workspaces. The move is one database transaction, is written to the log, and revokes the project's share links and tokens. File names in storage use the project id, not the workspace id, so no files are copied.
- **A solo user can be QA and engineer at once.** The same person may fix a bug and confirm it. An AI still may not confirm.
- **A plan that ends** returns the workspace to the free limits. It does not delete reports at once or lock the owner out.

### Billing and regional prices

Billing comes after the first release, but the data model allows for it now. Nothing here has been built or tested.

- **A price is its own record:** plan, region, currency, amount in whole units and billing period. It is never converted from dollars at checkout.
- **Prices are never edited.** A change adds a new record. A subscription points to the record it started with, so a workspace keeps its price.
- **One workspace has at most one active subscription.** It stores the provider, the provider's id, the price record and the paid-until date.
- **Providers sit behind one small interface:** start a checkout, cancel, and turn a provider's message into one of our own events. The rest of the app reads only our tables. Each message is checked for its signature and stored by its id, so a repeated message changes nothing.
- **A subscription cannot move between providers.** To switch, the old one ends with its period and a new one starts.
- **The region is chosen first and checked afterwards.** A checkout needs a price before we see the card. So the buyer picks a currency, and we then check the card's country. If it does not match, we cancel and refund, or renew at the full price.

| Provider | Rupiah | Recurring payment in rupiah | Who is the seller |
| --- | --- | --- | --- |
| Dodo Payments | Yes [S53]. Fixed prices per currency exist [S54] | Card, Apple Pay and Google Pay. GoPay is not listed [S55] | Dodo |
| Paddle | Not listed [S56] | None | Paddle |
| Midtrans | Rupiah only [S57] | Card and GoPay [S57] | We are |

**We pick Dodo over Paddle.** It lists rupiah, accepts a person in Indonesia with a government identity document as seller [S58], and returns the card's country with each payment (seen in its TypeScript package, version 2.68.0). We plan Midtrans for all rupiah payments, because GoPay matters to Indonesian users and its fee on small amounts is much lower. It makes us the seller, with the tax work that brings. Dodo serves every other country, and rupiah by card if Midtrans does not accept us.

**Check before signing up:** that a fixed rupiah price also works for renewals on Dodo, since its page on fixed prices does not name rupiah; and that Midtrans accepts a seller without a company. Midtrans tries a failed renewal only three more times, one hour apart [S57], so later reminders are our job.

The amounts and taxes stay open (topics 8.1 and 8.2).

### Human or AI as the fixer

A human engineer and an AI follow the same path: accept, fix, hand over. The [report format](report-format.md#status-flow) defines the states and who may do what.

### Does an AI manage with our report?

In a [small experiment](ai-reproduction-experiment.md), an AI reproduced all 11 fairly graded bugs from our masked report. With only the bug's title it managed 9 of 11. The format works on small apps. A real advantage over a good sentence is **not** shown.

### Hosting

```mermaid
flowchart LR
  G[Merge to main] --> T[CI: test and build one image]
  T --> R[(Image registry)]
  R --> S[Staging]
  S --> K{Owner approves}
  K --> Q[Production<br/>same image]
  Q -. problem .-> Z[Previous image]
```

- **Separate image deployments in Coolify**, not one Compose stack, because Compose has no rolling updates [S16]. Self-hosters get a Compose file.
- **`APP_ENV` is a label, not a wall.** Staging and production have different databases, buckets, tokens, cookies and domains.
- **Keep Coolify current and closed.** An earlier flaw let any team member take over the host [S17], and the newest release fixes critical flaws in its parts [S18]. Its own backup leaves out the encryption key [S19], so we store that separately.
- **Images are built in CI**, so builds never compete with production for memory.
- **R2 for the hosted version.** Storage goes from $0.015 to $0.0185 per GB each month. Accounts that start before 2027-01-01 keep the old price until 2027-03-15 [S14]. Outgoing traffic is free.

| Recordings each month, 50 MB, kept 30 days | Stored | R2 storage cost each month |
| ---: | ---: | ---: |
| 100 | 5 GB | $0 |
| 1,000 | 50 GB | $0.74 |
| 10,000 | 500 GB | $9.07 |

The sum is (stored GB − 10 free GB) × $0.0185.

- **R2 has no signed form uploads [S15]**, the usual way to limit size. We sign a PUT, check the real size afterwards and delete what is too large.
- **Resend's free plan allows 100 emails a day [S23].** Sign-in codes share that limit, so reaching it locks people out. Codes go first, and we get a warning at 70.
- **Self-hosters** can use any S3 service and any SMTP server. MinIO is no longer maintained [S20]. Garage has what we need [S22], but its one-machine setup is not meant for production [S21], so we offer it for trials and small teams.
- **Backups:** an hourly database dump, a weekly copy with another provider and a monthly automatic restore test. Up to one hour of reports can be lost. Recordings are not backed up, because they expire.
- **Monitoring:** an uptime check outside the server, an alert when a backup is late, error tracking without captured data, and server metrics.
- **Old and new versions overlap during a deploy**, so a database change adds first and removes in a later release.

### Developing only in cloud sessions

**Tested:** Bun, Node 26, PostgreSQL 18 in Docker, Chromium with our extension, Firefox release in Docker, Storybook and all builds run in the cloud container. One host is blocked: `ui.shadcn.com`, which the shadcn command needs. We used shadcn's public repository instead, and allowing the host is easier.

### Law

Indonesia's regulation PP 33/2026 on personal data takes effect on 2027-01-16 [S41], [S42]. It includes a breach notice within 3 × 24 hours [S41]. We read summaries by a law firm and an audit firm, not the regulation. The hosted version needs a legal check before strangers use it. This is not legal advice.

## confidence

**Overall: 78/100**, technical domain weights.

| Code | Axis | What it measures |
| --- | --- | --- |
| SQ | Source Quality | Authority of the sources |
| EC | Evidence Convergence | Independent sources that agree |
| CG | Claim Grounding | How directly the text supports the claim |
| CO | Coverage | Scope, time and alternatives |
| VR | Verification Rigor | Fetch success and freshness |

Scores are structured estimates, not statistics.

| | Claim | SQ | EC | CG | CO | VR | Score | Weakest axis |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| C1 | One capture codebase can cover Chrome and Firefox for clicks, console, errors, network and page changes | 80 | 70 | 75 | 65 | 85 | **76** | CO: tested on two small apps only |
| C2 | Firefox release cannot record a chosen tab, or tab sound, from an extension | 95 | 85 | 90 | 80 | 90 | **89** | CO: Firefox 162, may change |
| C3 | `debugger` should stay out of the main extension | 95 | 65 | 85 | 70 | 80 | **80** | EC: one vendor, but it is the authority |
| C4 | Default masking in rrweb is not safe for us, so masking must be set and tested | 95 | 60 | 95 | 75 | 85 | **83** | EC: one source, the authority |
| C5 | Labels and warnings do not stop a determined prompt injection, so report readers need little power | 85 | 80 | 85 | 65 | 75 | **79** | CO: models differ and change fast |
| C6 | A page recording must play without scripts, apart from the app's own origin | 80 | 75 | 85 | 70 | 80 | **78** | CO: our isolated player is not built yet |
| C7 | Email codes through Better Auth are acceptable for the first release, if pinned, hashed and narrowly configured | 80 | 60 | 70 | 60 | 80 | **71** | EC, CO: long record of flaws, no outside review |
| C8 | The same Apache-2.0 contract package may be used by the AGPL app and the Apache CLI | 95 | 80 | 80 | 65 | 80 | **81** | CO: AGPL is inferred from GPLv3; not legal advice |
| C9 | PostgreSQL alone is enough for data and jobs in the first release | 90 | 60 | 75 | 60 | 85 | **75** | CO: no load test |
| C10 | Hosted services should be separate image deployments, not one Compose stack | 95 | 70 | 90 | 75 | 80 | **83** | EC: one vendor |
| C11 | R2 fits video storage, with signed PUT uploads and size checks after upload | 95 | 60 | 90 | 65 | 75 | **78** | CO: signed size limits not tested on R2 |
| C12 | MinIO should not be bundled; Garage suits only small or trial self-hosting | 95 | 65 | 90 | 65 | 80 | **80** | CO: not run by us |
| C13 | A CLI is enough for the first release; no source shows that it always costs less than MCP | 70 | 65 | 80 | 60 | 75 | **71** | SQ, CO: vendor tests on other tasks |
| C14 | Indonesia's PP 33/2026 takes effect on 16 January 2027 | 75 | 75 | 85 | 65 | 75 | **75** | SQ: summaries only, official text not found |

## conflicts

| Question | One side | Other side | What we do |
| --- | --- | --- | --- |
| Do labels protect an AI? | Simple attacks succeed as rarely as 1% [S25] | Adaptive attacks succeed more than 95% of the time [S25] | Keep labels, but rely on limited power |
| CLI or MCP? | CLI used far fewer tokens [S52] | The cheaper one depends on the model [S51] | CLI first, without a cost claim |
| Newest versions everywhere? | Our first research pass, and our test, accept Hono 5 | A separate critical review advised one version back | Start one back for Hono and Storybook |
| Mask all text? | Safest | Hides wrong-text bugs | Mask by default, with a setting for test sites |

## unverified

Test these before we depend on them:

- Whether Chrome still allows recording right after it asks for the `tabCapture` permission.
- Adding the missing index to a 5-minute video in the browser.
- The page recording player in a sandbox on its own origin.
- Solid boxes that follow moving fields in a video.
- Whether R2 enforces a signed upload size.
- The cost of page recording on a real, heavy application.
- WebM playback in Safari.
- How our server behaves under load, and how fast it is from Indonesia.
- Whether Coolify fetches an image again when only its tag moved.

Gaps in the research:

- Posts that need a login (X, Instagram, TikTok, Facebook, Discord) were skipped. Reddit was not read.
- Indonesian and Chinese searches gave few useful technical sources.
- Pages were read through a tool that returns extracts, sometimes from a stored copy. Check the wording before quoting it elsewhere.
- We did not find the official text of PP 33/2026.

## references

- [S1] "rrweb guide." [Online]. Available: <https://github.com/rrweb-io/rrweb/blob/main/guide.md>. Accessed: 2026-12-23.
- [S2] "Chrome extension permissions list." [Online]. Available: <https://developer.chrome.com/docs/extensions/reference/permissions-list>. Accessed: 2026-12-23.
- [S3] "chrome.permissions." [Online]. Available: <https://developer.chrome.com/docs/extensions/reference/api/permissions>. Accessed: 2026-12-23.
- [S4] "chrome.debugger." [Online]. Available: <https://developer.chrome.com/docs/extensions/reference/api/debugger>. Accessed: 2026-12-23.
- [S5] "chrome.tabCapture." [Online]. Available: <https://developer.chrome.com/docs/extensions/reference/api/tabCapture>. Accessed: 2026-12-23.
- [S6] "Implement tabCapture API (Firefox bug)." [Online]. Available: <https://bugzilla.mozilla.org/show_bug.cgi?id=1391223>. Accessed: 2026-12-23.
- [S7] "Firefox StaticPrefList.yaml." [Online]. Available: <https://github.com/mozilla-firefox/firefox/blob/main/modules/libpref/init/StaticPrefList.yaml>. Accessed: 2026-12-23.
- [S8] "Implement audio capture for getDisplayMedia (Firefox bug)." [Online]. Available: <https://bugzilla.mozilla.org/show_bug.cgi?id=1541425>. Accessed: 2026-12-23.
- [S9] "Firefox built-in data consent." [Online]. Available: <https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/>. Accessed: 2026-12-23.
- [S10] "Firefox add-on policies." [Online]. Available: <https://extensionworkshop.com/documentation/publish/add-on-policies/>. Accessed: 2026-12-23.
- [S11] "Duration in WebM videos produced by Chrome." [Online]. Available: <https://blog.addpipe.com/duration-in-webm-videos-produced-by-chrome/>. Accessed: 2026-12-23.
- [S12] "Jam: Instant Replay." [Online]. Available: <https://jam.dev/docs/instant-replay.md>. Accessed: 2026-12-23.
- [S13] "Sentry: replay performance overhead." [Online]. Available: <https://docs.sentry.io/product/session-replay/web/performance-overhead/>. Accessed: 2026-12-23.
- [S14] "Cloudflare R2 pricing." [Online]. Available: <https://developers.cloudflare.com/r2/pricing/>. Accessed: 2026-12-23.
- [S15] "Cloudflare R2 presigned URLs." [Online]. Available: <https://developers.cloudflare.com/r2/api/s3/presigned-urls/>. Accessed: 2026-12-23.
- [S16] "Coolify rolling updates." [Online]. Available: <https://coolify.io/docs/applications/deployments/rolling-updates>. Accessed: 2026-12-23.
- [S17] "Coolify advisory GHSA-8g8g-9pv7-8jmg." [Online]. Available: <https://github.com/coollabsio/coolify/security/advisories/GHSA-8g8g-9pv7-8jmg>. Accessed: 2026-12-23.
- [S18] "Coolify changelog." [Online]. Available: <https://coolify.io/changelog>. Accessed: 2026-12-23.
- [S19] "Coolify instance backup." [Online]. Available: <https://coolify.io/docs/core/backup-and-recovery/instance-backup>. Accessed: 2026-12-23.
- [S20] "MinIO repository." [Online]. Available: <https://github.com/minio/minio>. Accessed: 2026-12-23.
- [S21] "Garage quick start." [Online]. Available: <https://garagehq.deuxfleurs.fr/documentation/quick-start/>. Accessed: 2026-12-23.
- [S22] "Garage S3 compatibility." [Online]. Available: <https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/>. Accessed: 2026-12-23.
- [S23] "Resend pricing." [Online]. Available: <https://resend.com/pricing>. Accessed: 2026-12-23.
- [S24] "Agentjacking: coding agents and fake Sentry errors." [Online]. Available: <https://tenetsecurity.ai/blog/agentjacking-coding-agents-with-fake-sentry-errors/>. Accessed: 2026-12-23.
- [S25] "The Attacker Moves Second." [Online]. Available: <https://arxiv.org/html/2510.09023v1>. Accessed: 2026-12-23.
- [S26] "Design patterns for securing LLM agents against prompt injection." [Online]. Available: <https://arxiv.org/html/2506.08837v3>. Accessed: 2026-12-23.
- [S27] "OpenPanel stored XSS through its replay player." [Online]. Available: <https://www.vulncheck.com/advisories/openpanel-from-2.3.0-before-3.17.1-stored-xss-via-session-replay-player>. Accessed: 2026-12-23.
- [S28] "Play safely in sandboxed iframes." [Online]. Available: <https://web.dev/articles/sandboxed-iframes.md.txt>. Accessed: 2026-12-23.
- [S29] "Recovering pixelated text from video." [Online]. Available: <https://positive.security/blog/video-depixelation>. Accessed: 2026-12-23.
- [S30] "NIST SP 800-63B-4, authenticators." [Online]. Available: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators>. Accessed: 2026-12-23.
- [S31] "Better Auth: email OTP." [Online]. Available: <https://better-auth.com/docs/plugins/email-otp>. Accessed: 2026-12-23.
- [S32] "Better Auth account takeover through email OTP." [Online]. Available: <https://www.vulncheck.com/advisories/better-auth-1.3.7-before-1.7.16-and-1.8.0-beta.0-before-1.8.0-beta.5-account-takeover-via-emailotp>. Accessed: 2026-12-23.
- [S33] "RFC 8252, OAuth 2.0 for Native Apps." [Online]. Available: <https://datatracker.ietf.org/doc/html/rfc8252>. Accessed: 2026-12-23.
- [S34] "RFC 10027, Security of Cross-Device Flows." [Online]. Available: <https://www.rfc-editor.org/rfc/rfc10027>. Accessed: 2026-12-23.
- [S35] "PostgreSQL 18 row security policies." [Online]. Available: <https://www.postgresql.org/docs/18/ddl-rowsecurity.html>. Accessed: 2026-12-23.
- [S36] "OWASP Top 10:2025." [Online]. Available: <https://top10.owasp.org/2025/0x00_2025-Introduction/>. Accessed: 2026-12-23.
- [S37] "TanStack npm compromise advisory." [Online]. Available: <https://github.com/TanStack/router/security/advisories/GHSA-g7cv-rxg3-hmpx>. Accessed: 2026-12-23.
- [S38] "pnpm supply chain security." [Online]. Available: <https://pnpm.io/supply-chain-security>. Accessed: 2026-12-23.
- [S39] "Chrome Web Store verified uploads." [Online]. Available: <https://developer.chrome.com/blog/verified-uploads-cws>. Accessed: 2026-12-23.
- [S40] "Chrome Web Store policy updates 2026." [Online]. Available: <https://developer.chrome.com/blog/cws-policy-updates-2026>. Accessed: 2026-12-23.
- [S41] "PP 33/2026 summary, SIP Law Firm." [Online]. Available: <https://siplawfirm.id/resources/pp-33-2026-pelindungan-data-pribadi>. Accessed: 2026-12-23.
- [S42] "GR 33/2026 summary, PwC Indonesia." [Online]. Available: <https://www.pwc.com/id/en/pwc-publications/services-publications/digital-publications/government-regulation-33-2026-personal-data-protection.html>. Accessed: 2026-12-23.
- [S43] "Apache License 2.0 and GPL compatibility." [Online]. Available: <https://apache.org/licenses/GPL-compatibility.html>. Accessed: 2026-12-23.
- [S44] "GNU license list." [Online]. Available: <https://www.gnu.org/licenses/license-list.html>. Accessed: 2026-12-23.
- [S45] "Formbricks license." [Online]. Available: <https://github.com/formbricks/formbricks/blob/main/LICENSE>. Accessed: 2026-12-23.
- [S46] "Node.js release schedule." [Online]. Available: <https://github.com/nodejs/Release/blob/main/schedule.json>. Accessed: 2026-12-23.
- [S47] "shadcn/ui: Base UI as the default." [Online]. Available: <https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-base-ui-default.mdx>. Accessed: 2026-12-23.
- [S48] "Announcing TypeScript 7.0." [Online]. Available: <https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/>. Accessed: 2026-12-23.
- [S49] "pg-boss README." [Online]. Available: <https://github.com/timgit/pg-boss>. Accessed: 2026-12-23.
- [S50] "Docker official image: PostgreSQL." [Online]. Available: <https://github.com/docker-library/docs/blob/master/postgres/content.md>. Accessed: 2026-12-23.
- [S51] "MCP vs CLI, Scale Labs." [Online]. Available: <https://labs.scale.com/blog/mcp-vs-cli>. Accessed: 2026-12-23.
- [S52] "MCP vs CLI vs skills, OpenRouter." [Online]. Available: <https://openrouter.ai/blog/insights/mcp-vs-cli-vs-skills>. Accessed: 2026-12-23.
- [S53] "Adaptive currency, Dodo Payments." [Online]. Available: <https://docs.dodopayments.com/features/adaptive-currency.md>. Accessed: 2026-12-23.
- [S54] "Localized pricing, Dodo Payments." [Online]. Available: <https://docs.dodopayments.com/features/localized-pricing.md>. Accessed: 2026-12-23.
- [S55] "Payment methods, Dodo Payments." [Online]. Available: <https://docs.dodopayments.com/id/features/payment-methods.md>. Accessed: 2026-12-23.
- [S56] "Supported currencies, Paddle." [Online]. Available: <https://developer.paddle.com/concepts/sell/supported-currencies.md>. Accessed: 2026-12-23.
- [S57] "Create subscription, Midtrans." [Online]. Available: <https://docs.midtrans.com/reference/create-subscription>. Accessed: 2026-12-23.
- [S58] "Accepted countries, Dodo Payments." [Online]. Available: <https://docs.dodopayments.com/miscellaneous/accepted-countries-and-territories.md>. Accessed: 2026-12-23.
- [S59] "Bun 1.5." [Online]. Available: <https://bun.com/blog/bun-v1.5.md>. Accessed: 2026-12-23.
- [S60] "Bun 1.4." [Online]. Available: <https://bun.com/blog/bun-v1.4>. Accessed: 2026-12-23.
- [S61] "Bun in Rust." [Online]. Available: <https://bun.com/blog/bun-in-rust.md>. Accessed: 2026-12-23.
- [S62] "Bun support status." [Online]. Available: <https://endoflife.date/bun>. Accessed: 2026-12-23.
- [S63] "Bun security advisories." [Online]. Available: <https://github.com/oven-sh/bun/security>. Accessed: 2026-12-23.

## recommendation

1. **Approve the stack and the security rules above.**
2. **Record a window in Firefox**, with a clear warning and a look at the video before upload. We had recommended page recording instead; the owner chose the window.
3. **Build in this order:** report format and API → Chrome capture with masking → web app with the confirm screen → CLI → Firefox → video in both browsers. That is release 1. Instant replay comes in release 2.
4. **Settle the open tests** in the first week of building, starting with video in both browsers.
5. **Repeat the AI experiment with real bugs** before we make any public claim about it.
6. **Get the legal check** before the hosted version opens to the public.
