# Marketing, social content and first customers

- Question: which channels and content formats suit an open source bug reporting tool, in Indonesia and internationally, and how do free users become paying customers?
- Depth: standard, with a separate skeptic pass. Public sources only, searched in English, Indonesian and Chinese
- Date: 2026-12-23
- Status: research. The owner decides on the plan; nothing here is an accepted decision.
- Sources: [source-ledger.yaml](source-ledger.yaml)
- Builds on: [rivals and positioning](../rivals-and-positioning/deep-research-brief.md)

Sales targets, prices and outreach lists are not in this public report.

## answer

**Find the first customers through conversations, and use content to become known.** The best documented comparable tools started with personal contact [S1][S2]. Content can bring many people at once, but reach and customers are different things [S11].

```mermaid
flowchart LR
  T[Conversations<br/>people we know, QA community, software houses] --> A[A team tries it]
  V[Content<br/>short videos, carousels, launch posts] --> A
  A --> F[First confirmed fix]
  F --> P[The team pays for hosting]
  F --> S[Shared reports reach new people] --> A
```

- **Make few ideas and adapt each one to many networks.** All of it can be generated without anyone on camera. Reddit, Product Hunt and Hacker News still need a person [S37][S38][S15].
- **In Indonesia, start with ISQA**, the QA community with 9,223 members in its Telegram group [S19].
- **Expect closed doors.** Several developer communities now refuse AI-made projects or AI-written posts [S15][S14][S17].
- **Never pose as users.** Our user-style videos always say who made them.

## reasoning

### How the first customers arrive

- PostHog reached its first ten users mostly through personal networks, then a couple dozen more through outreach. Its Hacker News launch came later and brought 300 deployments in a couple of days [S1].
- Retool sent a few hundred cold emails and got about three replies [S2].
- One founder's screen recording of an AI developer tool reached 221,000 views and brought 750 sign-ups. The author posted it for an existing audience and named no paying customers [S3].

These are stories told by the winners. We use them to choose where to start, not to predict results.

### Self-hosting builds trust, hosting earns the money

Plausible reported about $300 a month in donations from self-hosters next to more than 12,000 paying subscribers in 2024 [S4]. Donations are not the same as paid support, so this shows that donations stay small, not that self-hosters never pay.

For free plans, 3 to 5% paying within six months counts as good and 8 to 12% as great [S5]. A new, unknown product should also plan for 1%. We count workspaces, because invited teammates would inflate the number of sign-ups.

### Formats

| Format | Evidence | Can we make it without a camera? |
| --- | --- | --- |
| Silent POV video with text on screen | 1.5M views from an account with 238 followers for Granola; others in the same program got from 5,000 [S8] | Yes, with the tarsier as the actor |
| Carousel | 21.77% median engagement on LinkedIn, against 7.35% for video [S6] | Yes |
| Short launch video | A 25-second explainer for a free open source agent skill reached 1.1M views on X [S9] | Yes |
| Plain demo of the real product | 221,000 views and 750 sign-ups in the case above [S3] | Yes, once the product runs |
| Bug stories from the community | DEV and Sentry gave "Smash Stories" its own prize track [S12] | Yes, once there is an audience |
| Skits with actors | Many of the hits in the Cluely case [S11] | No |

What limits the hopes:

- Of 160 Cluely videos with more than 100,000 views each, 45% never named the product. One video with 49M views brought fewer than 100 downloads [S11].
- TikTok accounts with 1,000 to 5,000 followers average 350 views per video, down from 860 [S7].
- The median tracked developer tool launch on X got 411,000 views, but the list comes from a directory of launches and probably misses the small ones [S10].

Captions matter: PostHog estimates that about 80% of people browse with the sound off [S35]. PostHog also refuses AI-generated pictures of its mascot because they come out wrong [S34]. Our tarsier is drawn once as vector art and moved by code, so it always looks the same.

### Channels

| Channel | For | Finding |
| --- | --- | --- |
| ISQA | QA in Indonesia | Free meetups, city chapters, a yearly conference and open calls for speakers [S20] |
| LinkedIn | QA and engineers | 45.0M members in Indonesia [S22]. Generic AI content is shown to fewer people [S13] |
| TikTok and Instagram | Developers and testers, Indonesian first | Very large general audience [S22]. We found no numbers for QA content |
| X | Developers who use AI agents | Best evidence for launch videos [S9][S10] |
| Hacker News | Engineers | People must be able to try the product [S16], and generated or AI-edited text is banned [S15] |
| r/softwaretesting | QA | Strict no-promotion policy [S21] |
| r/opensource | Engineers | Closed to projects that use AI, are made by AI or are meant for AI [S14] |
| Lemmy selfhosted | Self-hosters | Allowed with a tag and a statement of where AI was used [S18] |
| awesome-selfhosted | Self-hosters | First release must be more than four months old, and generated contributions are banned [S17] |

### What can run without the owner

| Network or tool | Finding |
| --- | --- |
| TikTok | A tool that only posts to your own accounts is not accepted for public posting [S23] |
| X | $0.015 per post through the API, $0.200 with a link [S24]. Repeated posts are banned, and AI replies need written approval [S36] |
| LinkedIn | Automated comments lose reach and can get an account restricted [S41] |
| YouTube | AI is allowed, but videos that look mass-produced cannot earn ad money [S39] |
| Instagram, Facebook, Threads | Text and cartoons need no AI label [S40] |
| Reddit | Access for a tool needs approval, and similar posts across communities count as spam [S37] |
| Product Hunt | The profile must be a real person, not a company, and bots are banned [S38] |
| DEV | AI-assisted articles must say so and should not promote a business [S42] |
| Buffer | Free for 3 channels with 10 scheduled posts each [S25] |
| Postiz | From $29 a month for 5 channels, with API, CLI and MCP included [S26] |

Accounts always have to be created and approved by a person. The Buffer website is also blocked from our cloud environment today.

### Honesty and legal limits

This is research, not legal advice.

- **Say who made it.** US guidance wants the connection to the company in the post itself, and early in a video [S27].
- **Real testimonials only.** Indonesia's advertising code requires a real experience and a signed statement [S28].
- **AI labels.** Cartoons need none on Instagram [S29], and unrealistic animation needs none on YouTube [S30]. Realistic AI voices do on Instagram. We use the platform's own label there, and add no AI line to posts.
- **Music.** On TikTok, commercial use is limited to its commercial library, and those tracks may not be used elsewhere [S31]. We make our own sound.
- **Outreach.** GitHub data may not be used for unsolicited emails [S32]. In Indonesia, personal data found online still needs a legal basis [S33].

## confidence

**Overall headline: 68/100** (market-competitive pack, ceiling 80). All claims are weighted equally.

| Code | Axis | What it measures |
| --- | --- | --- |
| SQ | Source Quality | Authority and tier of sources (T0 to T3) |
| EC | Evidence Convergence | Independent sources agreeing |
| CG | Claim Grounding | How well excerpts support the claim |
| CO | Coverage | Scope, geography, time and alternatives explored |
| VR | Verification Rigor | Fetch success, ledger quality and recency |

Scores are structured estimates, not statistical certainty.

| ID | Claim | SQ | EC | CG | CO | VR | Headline | Weakest axis |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | The first customers of comparable tools came from personal contact, and content reach helped later | 72 | 60 | 78 | 50 | 78 | **67** | CO: a few well-known winners, no failed companies |
| C2 | Self-hosters rarely fund a project, and 3 to 5% of free sign-ups paying within six months is a good result, not a cautious one | 78 | 58 | 80 | 55 | 78 | **69** | CO: one company and one survey |
| C3 | Carousels lead on engagement on LinkedIn and Instagram, while small accounts get few views on TikTok | 74 | 70 | 80 | 62 | 76 | **72** | CO: averages across all industries |
| C4 | Silent text-led videos and short plain demos can travel far from small accounts or for small developer tools | 50 | 55 | 70 | 42 | 66 | **56** | CO: hits only, and one source contradicts itself |
| C5 | Large view counts can bring almost no users, especially when the product is not named | 55 | 45 | 82 | 45 | 72 | **59** | EC and CO: one extreme case |
| C6 | Several developer communities now restrict AI-made projects or AI-written posts | 85 | 82 | 86 | 68 | 80 | **80** | CO: other communities were not read |
| C7 | Indonesia has a reachable QA community, and LinkedIn is large there | 76 | 60 | 80 | 58 | 82 | **71** | CO: no data on how active members are |
| C8 | Posting can be automated for some networks, but TikTok does not accept a tool built only for your own accounts | 90 | 62 | 86 | 70 | 80 | **77** | EC: each rule has one official source |
| C9 | Company-made content must be recognizable as such, testimonials must be real and documented, and cartoons need no AI label on Instagram and YouTube | 86 | 72 | 80 | 62 | 78 | **75** | CO: summary level, not legal advice |
| C10 | A drawn mascot is a safer choice than generated pictures or AI people posing as users | 58 | 48 | 66 | 45 | 72 | **57** | CO: one company and a trend in opinion |

## conflicts

- **Does content bring first customers?** PostHog and Retool point to personal contact [S1][S2]. The screen recording case shows that one post can bring hundreds of sign-ups [S3]. The difference may be the existing audience, which we don't have.
- **Is a big view count worth chasing?** Launch directories celebrate views [S10], while Cluely shows that they can bring almost nothing [S11].
- **Carousel or video?** Carousels win on engagement [S6]. That does not prove that more people see them or act on them.

## unverified

- Growth of a small QA or developer tool through short video in Indonesia: we found no example with numbers.
- Which QA jokes and formats do well on TikTok, Instagram and Threads in Indonesia. These sites block our tools, so a person has to look.
- Current rules of r/selfhosted and r/QualityAssurance.
- Bluesky's rules on automated accounts.
- Whether a hosted posting service can publish publicly to TikTok for a new account. This needs a test.
- How active the ISQA group is, and whether its admins allow tool makers to post.
- How Indonesian software houses buy and pay for tools.
- How many people who open a shared report become users. We found no measured rate for comparable products.
- The Retool quote was read once and not fetched again, so it counts as a snippet only.
- Page text was read through a fetch tool that summarizes, and some pages were stored copies. Check a quote on the live page before publishing it.

## references

- [S1] PostHog, "How we got our first 1,000 users," <https://newsletter.posthog.com/p/how-we-got-our-first-1000-users> (accessed 2026-12-23).
- [S2] First Round Review, "Retool's path to product-market fit," <https://review.firstround.com/retools-path-to-product-market-fit-lessons-for-getting-to-100-happy-customers-faster> (accessed 2026-12-23).
- [S3] Indie Hackers post, "A tweet about my AI dev tool hit 250K views," <https://www.indiehackers.com/post/a-tweet-about-my-ai-dev-tool-hit-250k-views-i-didnt-even-have-a-product-yet-6e259bad5c> (accessed 2026-12-23).
- [S4] Plausible, "Plausible Community Edition," <https://plausible.io/blog/community-edition> (accessed 2026-12-23).
- [S5] ChartMogul, "SaaS conversion report," <https://chartmogul.com/reports/saas-conversion-report/> (accessed 2026-12-23).
- [S6] Buffer, "Best content format on social media," <https://buffer.com/resources/data-best-content-format-social-media/> (accessed 2026-12-23).
- [S7] Socialinsider, "Social media statistics 2026," <https://www.socialinsider.io/blog/social-media-statistics-2026/> (accessed 2026-12-23).
- [S8] Lightreel, "AI prosumer tool marketing, December 2026," <https://lightreel.ai/blogs/ai-prosumer-tools-on-tiktok> (accessed 2026-12-23).
- [S9] LaunchVideo, "OpenAEO launch on X," <https://www.launchvideo.com/directory/jam> (accessed 2026-12-23).
- [S10] Doomers AI, "Launch benchmarks for developer tools on X," <https://doomers.ai/launch-benchmark/dev-tools> (accessed 2026-12-23).
- [S11] Dark UGC, "How Cluely got 169M views in one summer," <https://darkugc.com/newsletter/how-cluely-got-169m-views-in-one-summer-and-why-it-stopped> (accessed 2026-12-23).
- [S12] DEV and Sentry, "Bug Smash," <https://dev.to/bugsmash> (accessed 2026-12-23).
- [S13] LinkedIn, "Keeping conversations real on LinkedIn," <https://news.linkedin.com/2026/keeping-conversations-real-on-linkedin> (accessed 2026-12-23).
- [S14] Help Net Security, "r/opensource bans AI projects," <https://helpnetsecurity.com/2026/10/26/reddit-r-opensource-ai-ban> (accessed 2026-12-23).
- [S15] Hacker News, "Hacker News guidelines," <https://news.ycombinator.com/newsguidelines.html> (accessed 2026-12-23).
- [S16] Hacker News, "Show HN guidelines," <https://news.ycombinator.com/showhn.html> (accessed 2026-12-23).
- [S17] awesome-selfhosted, "Contributing to awesome-selfhosted," <https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/CONTRIBUTING.md> (accessed 2026-12-23).
- [S18] lemmy.world, "Promotion rules of the selfhosted community on Lemmy," <https://lemmy.world/comment/24523312> (accessed 2026-12-23).
- [S19] ISQA, "ISQA on Telegram," <https://t.me/sqa_id> (accessed 2026-12-23).
- [S20] ISQA, "Indonesia Software Quality Assurance," <https://isqa.or.id> (accessed 2026-12-23).
- [S21] The CTO Club, "Best software testing communities," <https://thectoclub.com/software-testing/best-software-testing-communities/> (accessed 2026-12-23).
- [S22] DataReportal, "Digital 2027: Indonesia," <https://datareportal.com/reports/digital-2027-indonesia> (accessed 2026-12-23).
- [S23] TikTok, "Content sharing guidelines," <https://developers.tiktok.com/doc/content-sharing-guidelines/> (accessed 2026-12-23).
- [S24] X, "X API pricing," <https://docs.x.com/x-api/getting-started/pricing.md> (accessed 2026-12-23).
- [S25] Buffer, "Buffer pricing," <https://buffer.com/pricing> (accessed 2026-12-23).
- [S26] Postiz, "Postiz pricing," <https://postiz.com/pricing> (accessed 2026-12-23).
- [S27] US Federal Trade Commission, "FTC's endorsement guides: what people are asking," <https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking> (accessed 2026-12-23).
- [S28] Dewan Periklanan Indonesia, "Etika Pariwara Indonesia 2020," <https://dewaniklanindonesia.com/wp-content/uploads/2025/05/EPI-2020.pdf> (accessed 2026-12-23).
- [S29] PetaPixel, "AI images that look real now need a label on Instagram," <https://petapixel.com/2026/12/03/ai-generated-photos-that-look-real-now-require-a-label-on-instagram/> (accessed 2026-12-23).
- [S30] YouTube, "Disclosing altered or synthetic content," <https://support.google.com/youtube/answer/14328491> (accessed 2026-12-23).
- [S31] TikTok, "Commercial Music Library user terms," <https://www.tiktok.com/legal/page/global/commercial-music-library-user-terms/en> (accessed 2026-12-23).
- [S32] GitHub, "GitHub acceptable use policies," <https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies> (accessed 2026-12-23).
- [S33] Hukumonline, "Using people's online data for promotion," <https://www.hukumonline.com/klinik/a/hukumnya-pakai-data-orang-di-internet-untuk-promosi-lt5257a9e5da168/> (accessed 2026-12-23).
- [S34] PostHog, "Visual identity handbook," <https://posthog.com/handbook/brand/visual-identity> (accessed 2026-12-23).
- [S35] PostHog, "Social media handbook," <https://posthog.com/handbook/content/social-media> (accessed 2026-12-23).
- [S36] X, "Automation rules," <https://help.x.com/en/rules-and-policies/x-automation> (accessed 2026-12-23).
- [S37] Reddit, "Responsible Builder Policy," <https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy> (accessed 2026-12-23).
- [S38] Product Hunt, "Community guidelines," <https://help.producthunt.com/en/articles/3615694-community-guidelines> (accessed 2026-12-23).
- [S39] YouTube, "YouTube channel monetization policies," <https://support.google.com/youtube/answer/1311392> (accessed 2026-12-23).
- [S40] Viraly, "AI content labels in 2026," <https://viraly.io/blog/ai-content-label> (accessed 2026-12-23).
- [S41] LinkedIn, "Authentic content and conversations on LinkedIn," <https://news.linkedin.com/2026/authentic-content-and-conversations> (accessed 2026-12-23).
- [S42] DEV, "Guidelines for AI-assisted articles on DEV," <https://dev.to/guidelines-for-ai-assisted-articles-on-dev> (accessed 2026-12-23).

## recommendation

1. **Talk first.** Hold conversations with QA teams and software houses while the product is being built, and offer ISQA a talk that is useful without the product.
2. **Adapt four ideas a week** to every network that fits, for eight weeks. Then keep only what brings teams that confirm a fix.
3. **Put the product's idea and name in every video**, and mark each one as ours.
4. **Let a person write and answer** wherever a community asks for that.
5. **Tag a real release early.** The waiting time for awesome-selfhosted starts there.
6. **Read the rules again** on the day of each launch post. Several changed in the last three months.
