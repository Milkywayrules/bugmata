# usetarsee design system, onboarding and highlight tour

- Date: 2026-12-23
- Covers topics 1.7, 5.1, 5.2, 5.3 and 6.2.2 of the [topic tree](../../topic-tree.md)
- Depth: standard research with a skeptic pass. Public sources only, in English and Chinese, plus Indonesian searches that found nothing usable
- Files: [source-ledger.yaml](source-ledger.yaml) and [theme.css](theme.css), which is the one source for color values
- Status: the look and the playground are decided. The rest is a proposal

The product name is "usetarsee": one word, always lowercase, never shortened. The repository keeps its old name for now.

## answer

**Look.** Take the yellow, indigo, red-orange and cream of the reference image and give each strong color one meaning: yellow for a person's turn, indigo for AI, red-orange for the bug. A word and an icon always say the same thing, so nobody has to know the colors.

**Base.** Use shadcn/ui with Base UI primitives and Tailwind CSS variables [S12][S13][S14]. The full light and dark theme is in [theme.css](theme.css).

**Playground.** Publish Storybook as a static website, so that the owner can open every component in a browser without a local machine [S17].

**Onboarding.** Open with a ready-made sample report and a short checklist. Offer the highlight tour instead of starting it by itself, keep it to four steps, and make it replayable from Help [S4][S7].

**Extension.** Give it its own single welcome page: pin it, try the shortcut, record a practice bug [S33].

**Standard.** Aim for WCAG 2.2 AA [S21]. Every action works from the keyboard, and movement switches off when the system asks for less motion.

```mermaid
flowchart LR
  A[QA records the bug] --> B{Who fixes it?}
  B -->|person| C[Engineer fixes]
  B -->|AI| D[AI fixes]
  C --> E[Hand over for checking]
  D --> E
  E --> F{QA compares before and after}
  F -->|fixed| G[Confirmed]
  F -->|still broken, or cannot check| B
  classDef person fill:#fccf08,color:#181719,stroke:#181719
  classDef ai fill:#2f1da9,color:#ffffff,stroke:#2f1da9
  class A,C,F person
  class D ai
```

## reasoning

### Theme

Only the color families and the mood come from the reference image. Every value is our own, shifted slightly from it. Its logo and its cat are not used.

| Main color | Contrast | What we do with it |
| --- | --- | --- |
| Yellow `#fccf08` | 1.49 on white, 11.97 under dark ink | A fill with dark text on it. Never text on white |
| Indigo `#2f1da9` | 11.23 under white | AI actions. As a thin line or underlined text, also links and the focus ring in the light theme |
| Red-orange `#f64b2b` | 3.52 on white | Marks on the timeline, on white or cream only, because it falls below 3 on sand. Text uses the darker `#c1330f` |
| Cream `#fef9f2` | background only | Panels, with white for the page |

We computed 26 pairs of text or lines on their backgrounds. Text reaches at least 4.5:1, and input borders and focus rings at least 3:1, in both themes. The focus ring keeps a gap of 3 px, so that it stays visible around a yellow button in the dark theme. The tightest text pair is error text on its tinted background, at 4.77 in the light theme.

We also simulated the three kinds of color blindness. Yellow, indigo and red-orange stay apart in all of them. The green for success and the red for errors come close together for people who lack red cones, so a status must never be a colored dot alone.

Giving AI its own color is debated. Red Hat's PatternFly says not to [S30]. IBM's Carbon does it, but requires a label [S31]. We keep the color and follow Carbon: the word and icon carry the meaning, and the color only repeats it. "Needs a check" uses a pale amber with a person icon, because strong yellow could be read as a warning.

| Part | Choice | Why |
| --- | --- | --- |
| Headings | Gabarito | Rounded and heavy, close to the mood of the image |
| Text | Atkinson Hyperlegible Next | Made so that similar letters are easy to tell apart |
| Logs and commands | Atkinson Hyperlegible Mono | Same family, so code does not feel foreign |
| Corners | 12 px base | A little rounder than the shadcn/ui default, to suit the mascot |
| Shadow | Outline first, shadow only on floating parts | Works the same in both themes |

All three fonts use the SIL Open Font License [S35]. Ship the font files ourselves instead of loading them from another company.

### The tarsier

The owner chose the yellow, friendly look. Its fur is the same yellow as the theme, so it needs a white, cream or indigo background, or its dark outline on yellow.

Use it where the screen is empty or a step is finished: empty lists, first run, the extension welcome and a confirmed fix. Keep it out of the report view, where it would compete with the evidence. It never points at an error and never blocks a control.

### Using the theme on the components

- Base UI is what a new shadcn/ui project gets since July 2026. Radix is still supported, so an older example is not wrong, only different [S12].
- Our extra colors are added as variables and exposed with `@theme inline` [S13][S14].
- shadcn/ui paints hovered menu items with `accent` and quiet buttons with `secondary`, so both stay neutral. Indigo has its own `ai` tokens, or every hover would look like AI.
- We change tokens first, component code second. A component that needs a color outside the tokens is a sign that a token is missing.

Inside a page that is being recorded, our interface sits in a shadow root. Three things still leak or break:

1. Popovers and dialogs render into the page body unless we pass them a container inside the shadow root [S15].
2. `rem` sizes follow the page, so they must become `px` when we build [S15].
3. Tailwind 4 `@property` rules can end up in the page and break its gradients [S16]. For a bug recorder this is serious, because we would change the page under test. Rename them at build time and test on a page that uses Tailwind 3.

### Playground

| Option | For | Against |
| --- | --- | --- |
| **Storybook 11** | Documentation, accessibility panel, tests from the same examples, any static host [S17][S18] | Heavier and slower to start. Version 11 is very new |
| Ladle | Starts in about 1.2 seconds, against 8 for Storybook 8 in the same comparison [S36] | No add-ons [S36], last release in November 2025 [S37] |
| Histoire | Starts in about 2 seconds [S36] | React support is experimental [S36], and version 1 is still in beta [S38] |

GitHub Pages fits the playground of an open source repository. Its rules forbid running an online business on it, so the hosted service must live elsewhere [S19].

Take the screenshots for visual tests in one fixed container, because rendering differs between machines [S20].

### Onboarding

| | Evidence |
| --- | --- |
| Against tours | In a test with 70 people on simple phone apps, a tutorial did not raise success (91% with, 94% without) and tasks felt harder [S1]. Tutorials are quickly forgotten [S2] |
| For tours | In a study with over 45,000 players, tutorials raised play time by up to 29%, but only in the most complex of three games [S3] |
| Length | One vendor sees 74% completion at four steps and 16% at seven or more [S4]. Another sees a median of 29%, 73% for one or two steps and 8% for nine or more [S5] |
| Who starts it | Tours that a person starts finish more often than ones that appear after a delay [S4] |

A report view with video, console and network is closer to the complex case, so a tour is worth having. It is not worth forcing. A sample report with a checklist comes first because it gives people something real to touch. A practitioner guide recommends sample data [S7], and one commenter in a thread that mostly dislikes tours prefers a checklist with sample data [S6]. We found no experiment that proves it, so treat it as a bet to test.

### Highlight tour

```mermaid
stateDiagram-v2
  [*] --> Offered: first time on a report
  Offered --> Step: Show me around
  Offered --> Dismissed: Not now
  Step --> Step: Next or Back
  Step --> Completed: Done on the last step
  Step --> Skipped: Skip or Esc
  Completed --> Step: Replay from Help
  Skipped --> Step: Replay from Help
  Dismissed --> Step: Start from Help
```

| Step | Points at | Says |
| --- | --- | --- |
| 1. Watch it happen | Timeline | Each mark is something that happened. Pick one to jump to it, in the video when there is one |
| 2. See what broke | Events | Clicks, console and network share one clock, and the video joins in when there is one |
| 3. Fix it, or hand it to AI | Fix panel | Both get the full report and hand it back the same way |
| 4. You make the final call | Confirm panel | Whoever fixed it, someone with the QA role compares and confirms |

Rules:

- **Remember per person, on the server:** tour name, version, completed or skipped, last step and time. It then stays away on every device. A new version shows a small dot on Help and does not open by itself.
- **Focus:** the tour starts after a click, moves focus to the card, keeps it there, and returns it to where it was. Focus never moves on page load [S8]. A future step that asks the person to use the highlighted control must not trap focus.
- **Keys:** right arrow for next, left arrow for back, Esc to skip, Tab between the buttons.
- **Missing target:** go to the next step that has one. Never show a card that points at nothing.
- **Scrolling:** bring the target into view first, then show the card.
- **Reduced motion:** the highlight jumps instead of sliding.
- **Small screens:** the card takes the width of the panel.

**Our own or a library?** Our own, for control over focus, look and wording. Base UI Popover already handles position and focus [S9], so what is left is the step order, the highlight, scrolling and storage. Size is not the reason. If it takes more than about two days of work, use driver.js: it is MIT, has a mode without its own styles, and traps focus [S10]. Shepherd and intro.js are AGPL, which we avoid so that the license choice for the product stays open [S11].

### Onboarding in the extension

The extension needs its own, because its first problem is different: people cannot find its icon. Mozilla recommends a brief page with at least one activity the person can do at once [S33].

1. **Pin it.** Chrome can tell us whether the icon is on the toolbar, so the step can tick itself [S34].
2. **Try the shortcut.** Show the key that is really set, not the one we suggested.
3. **Record the practice bug.** It runs on our own sample page and creates a real report.

No highlight tour over other people's websites. It would cover the page under test.

### Key screens

| Screen | What matters |
| --- | --- |
| Capture | One main button for recording, and one for a screenshot. Video and voice are off until QA turns them on. Saving the last two minutes joins in [release 2](../../decisions/2026-12-23-position-and-first-release.md#three-things-that-sound-alike) |
| Check before sending | QA fills in a title, what they expected and what happened. The filter hides passwords and tokens that it recognizes. It can miss a secret, and it cannot spot people's names, such as a button that says "Deliver to" and a customer. So the screen lists the name of every clicked element, and QA can hide a name or remove any step, message, request, screenshot, video or sound. Nothing leaves the browser before QA presses Submit |
| Report | Video, events, console and network share one clock. Pick an event and the video jumps, if there is one [S32]. The fix panel offers "Fix it myself", "Hand to AI" and "Assign a teammate" as equals |
| Confirm | Original, before and after, side by side, as in the [first release](../../decisions/2026-12-23-position-and-first-release.md#release-1). Before and after can each be a capture, attached files or a reason why there is none, and the screen says which. One slider moves the recordings. The rules are in [when QA rejects a fix](../../decisions/2026-12-23-when-qa-rejects-a-fix.md). Three answers: fixed, still broken, or cannot check. The last two ask for one line, open the report again and leave it without an assignee. The previous fixer is suggested, and anyone can take it. "Cannot check" does not count as a failed attempt. A new recording is offered after "still broken" and can be skipped |

This follows the decision that [an engineer or an AI can fix a report](../../decisions/2026-12-23-human-or-ai-fixer.md). The states are the same for both, and only the name, the icon and the color differ. AI setup is an optional step at first run. Text shows separately what AI proposed, what it changed and what a person confirmed, with who and when.

### Keyboard

| Where | Keys |
| --- | --- |
| Everywhere | `Ctrl` or `Cmd` + `K` opens the menu, `?` lists the shortcuts |
| Report | Play, next event, previous event, take the fix, hand to AI, copy link |
| Extension | At most four suggested shortcuts [S24] |

- Single letters must be possible to turn off, to change or to limit to a focused part [S23]. We offer the switch.
- `Alt+Shift+letter` is our starting point for the extension, but it is not free of conflicts. In Firefox on Windows, a page can use the same keys [S25]. On systems that switch keyboard layout with `Alt+Shift`, it may never reach us.
- So after installing, read which shortcuts were really registered, show those, link to the browser's shortcut settings, and keep a button for every command.

### Motion, speed and feedback

| Use | Time |
| --- | --- |
| Press and hover | 120 ms |
| Menu and tour card | 200 ms |
| Panel and dialog | 300 ms, and shorter when closing |
| Anything started from the keyboard | none |

These sit inside the range that Nielsen Norman Group recommends [S26]. The keyboard rule is our own convention.

- Answer every press within 0.1 seconds, and show progress when something takes longer than one second [S29].
- Prefer undo to "Are you sure?" for anything that can be undone. Ask first only when it cannot.
- Use a skeleton when it stops the layout from jumping, not to make waiting feel shorter. The evidence for that is mixed [S27][S28].

| State | What it shows |
| --- | --- |
| Empty | What will be here, one action, and the sample report |
| Loading | The layout at once, then the video if there is one, then the logs |
| Error | What failed, what is safe, and what to do |
| Offline | The capture is saved on this device. After QA presses Submit, it goes out when the connection is back |

### Accessibility

WCAG 2.2 AA is the target [S21]. The new European standard, EN 301 549 v4.1.1, includes it and adds more, so meeting WCAG alone is not the same as meeting that standard [S22]. We should not claim more than WCAG.

1. **On every change:** automatic checks on each component. They find at most about 57% of the problems, by their maker's own count [S18].
2. **On every change:** a keyboard run through capture, report, fix and confirm.
3. **Before each release:** a pass with NVDA and with VoiceOver, at 200% zoom and at 320 px width.

The player needs real buttons, a slider that speaks the time, and the event list as its text form. A recording never starts by itself.

### What was tried in the prototype

A clickable prototype of these screens exists as a private design canvas. In it we checked:

- All four tour steps with the mouse and the arrow keys, going back, Skip and Esc. Focus stayed in the card and returned to the button that opened it.
- The tour at 390 px width, where the card stays inside the screen.
- Taking a report as an engineer and handing it over.

Not checked: screen readers, real browsers other than Chromium, and real users. One known gap for the build: when a button in the fix panel disappears after a click, focus must move to the new heading.

## confidence

**Overall headline: 72/100** (technical pack). Scores are structured estimates, not statistics. Contested claims are capped at 55.

| Code | Axis | What it measures |
| --- | --- | --- |
| SQ | Source Quality | Authority of the sources |
| EC | Evidence Convergence | Independent sources that agree |
| CG | Claim Grounding | How well the text supports the claim |
| CO | Coverage | Scope and alternatives explored |
| VR | Verification Rigor | Reading success, record quality and age |

| Id | Claim | SQ | EC | CG | CO | VR | Headline | Weakest axis |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | A tour should be short, offered and replayable; four steps is our choice, not a proven best length. | 80 | 68 | 76 | 55 | 80 | **73** | CO: no study of a tool like ours |
| C2 | A sample report plus a short checklist should teach better than a tour. | 45 | 45 | 50 | 40 | 65 | **50** | EC: opinions and practitioner advice, no experiment |
| C3 | Building our own small tour on Base UI Popover is reasonable, with driver.js as the fallback. | 80 | 60 | 68 | 65 | 80 | **71** | EC: our own judgment on verified facts |
| C4 | A tour that only explains should hold focus; a step where the person must use the page should not. | 85 | 55 | 65 | 60 | 80 | **70** | EC: Chrome guidance is the main source |
| C5 | shadcn/ui with Base UI and Tailwind variables is a sound base. | 92 | 75 | 85 | 78 | 85 | **84** | EC: all project documentation |
| C6 | In-page extension interface needs a shadow root, and that alone is not enough isolation. | 80 | 68 | 82 | 65 | 75 | **75** | CO: not tested on real pages yet |
| C7 | Storybook as a static website is the best playground for us. | 85 | 60 | 72 | 62 | 78 | **72** | EC: the comparison with lighter tools is ours |
| C8 | WCAG 2.2 AA is the right target, and automatic checks find only part of the problems. | 92 | 78 | 85 | 75 | 82 | **83** | CO: legal use of the EU standard read second-hand |
| C9 | Single-letter shortcuts must be avoidable, and Alt+Shift shortcuts will sometimes conflict. | 94 | 82 | 88 | 65 | 84 | **84** | CO: not tried on each operating system |
| C10 | Motion of 120, 200 and 300 ms, and none for keyboard actions. | 78 | 62 | 74 | 60 | 78 | **71** | CO: the keyboard rule rests on one designer |
| C11 | Skeleton screens do not reliably feel faster than a spinner. | 68 | 50 | 70 | 50 | 72 | **55** | EC: sources disagree |
| C12 | A fixed color for people, AI and the bug helps, as long as words and icons carry the meaning. | 75 | 45 | 55 | 50 | 75 | **55** | EC: two large design systems disagree |
| C13 | The report should keep video, events, console and network on one clock. | 84 | 60 | 82 | 58 | 80 | **74** | EC: one product documents it in detail |
| C14 | The extension needs its own one-page welcome, with one practice action. | 90 | 65 | 84 | 65 | 80 | **78** | EC: browser vendors only |
| C15 | The chosen fonts can be used in the product. | 92 | 70 | 85 | 75 | 86 | **82** | EC: each license comes from its own project only |

## conflicts

- **Tour completion.** Two vendors report very different numbers [S4][S5]. They have different customers and count differently. Neither measures learning, so we do not set a completion target.
- **Do tutorials help?** Not in simple phone apps [S1], yes in a complex game [S3]. We read this as "it depends on complexity".
- **A color for AI.** PatternFly advises against it [S30] and Carbon builds on it [S31].
- **Skeleton screens.** The worst of three options in one small test [S27], and faster-feeling according to studies cited in another paper [S28].
- **Tour focus.** Chrome's guide calls its steps non-modal, but its example makes the page behind inert [S8]. For a tour that only explains, both lead to the same behavior.
- **Size of driver.js.** An older listing says 5 KB. We measured about 15 KB compressed for version 1.14 [S10].

## unverified

- That a sample report with a checklist teaches better than a tour. No controlled comparison found.
- How `Alt+Shift` shortcuts behave on macOS, on Windows with several keyboard layouts, and on Linux.
- Whether every Storybook add-on we want supports version 11.
- Whether the `@property` problem in WXT has been fixed since the copy we read.
- Whether EN 301 549 v4.1.1 has been cited in the EU Official Journal.
- Community opinion in Indonesian. Posts that need a login on X, Instagram, TikTok and Facebook were skipped.
- Pages were read through a tool that extracts text from stored copies. Check the wording on the live page before quoting it in public.

## references

- [S1] Nielsen Norman Group, "Mobile Tutorials: Wasted Effort or Efficiency Boost?," 2020-03-08, <https://www.nngroup.com/articles/mobile-tutorials/> (accessed 2026-12-23).
- [S2] Nielsen Norman Group, "Onboarding Tutorials vs. Contextual Help," 2023-02-12, <https://www.nngroup.com/articles/onboarding-tutorials/> (accessed 2026-12-23).
- [S3] Andersen et al., CHI 2012, "The Impact of Tutorials on Games of Varying Complexity," 2012, <https://grail.cs.washington.edu/projects/game-abtesting/chi2012/chi2012.pdf> (accessed 2026-12-23).
- [S4] Chameleon, "Effective product tour metrics," <https://www.chameleon.io/blog/effective-product-tour-metrics> (accessed 2026-12-23).
- [S5] Produktly founder on Indie Hackers, "Onboarding benchmarks from real data across 464 SaaS products," 2026-08-13, <https://www.indiehackers.com/post/onboarding-benchmarks-from-real-data-across-464-saas-products-median-tour-completion-is-29-6288651c93> (accessed 2026-12-23).
- [S6] Hacker News commenters, "Discussion of product tours," <https://hn.svelte.dev/item/48028546> (accessed 2026-12-23).
- [S7] Woshipm contributor, "Beginner guidance in products (Chinese)," <https://www.woshipm.com/pd/5546190.html> (accessed 2026-12-23).
- [S8] Chrome for Developers, "Creating Persistent App Tours," <https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/persistent-app-tours> (accessed 2026-12-23).
- [S9] Base UI, "Popover," <https://base-ui.com/react/components/popover> (accessed 2026-12-23).
- [S10] driver.js, "driver.js 1.14.0 package," <https://www.npmjs.com/package/driver.js> (accessed 2026-12-23).
- [S11] Shepherd, "shepherd.js 16.0.0 package," <https://www.npmjs.com/package/shepherd.js> (accessed 2026-12-23).
- [S12] shadcn/ui, "Base UI by default," 2026-07, <https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default> (accessed 2026-12-23).
- [S13] shadcn/ui, "Theming," <https://ui.shadcn.com/docs/theming> (accessed 2026-12-23).
- [S14] Tailwind CSS, "Theme variables," <https://tailwindcss.com/docs/theme> (accessed 2026-12-23).
- [S15] WXT, "Frequently Asked Questions," <https://wxt.dev/guide/resources/faq> (accessed 2026-12-23).
- [S16] WXT issue tracker, "CSS @property conflicts when extension uses Tailwind v4 and host page uses Tailwind v3," <https://github.com/wxt-dev/wxt/issues/1955> (accessed 2026-12-23).
- [S17] Storybook, "Publish Storybook," <https://storybook.js.org/docs/sharing/publish-storybook> (accessed 2026-12-23).
- [S18] Storybook, "Accessibility tests," <https://storybook.js.org/docs/writing-tests/accessibility-testing> (accessed 2026-12-23).
- [S19] GitHub, "GitHub Pages limits," <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits> (accessed 2026-12-23).
- [S20] Playwright, "Visual comparisons," <https://playwright.dev/docs/test-snapshots> (accessed 2026-12-23).
- [S21] W3C, "Web Content Accessibility Guidelines (WCAG) 2.2," 2024-12-12, <https://www.w3.org/TR/WCAG22/> (accessed 2026-12-23).
- [S22] Deque, "EN 301 549 v4.1.1 is final," <https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/> (accessed 2026-12-23).
- [S23] W3C, "Understanding SC 2.1.4 Character Key Shortcuts," <https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html> (accessed 2026-12-23).
- [S24] Chrome for Developers, "chrome.commands," <https://developer.chrome.com/docs/extensions/reference/api/commands> (accessed 2026-12-23).
- [S25] MDN, "accesskey," <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/accesskey> (accessed 2026-12-23).
- [S26] Nielsen Norman Group, "Executing UX Animations: Duration and Motion Characteristics," 2020-02-09, <https://www.nngroup.com/articles/animation-duration/> (accessed 2026-12-23).
- [S27] Viget, "A Bone to Pick with Skeleton Screens," 2017-10-19, <https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens> (accessed 2026-12-23).
- [S28] Utrecht University, ECCE 2022, "Time for a change: Reducing perceived waiting time by making it more active," 2022, <https://dspace.library.uu.nl/bitstream/handle/1874/431886/3552327.3552329.pdf?sequence=1> (accessed 2026-12-23).
- [S29] Nielsen Norman Group, "Response Times: The 3 Important Limits," 1993-01-01, <https://www.nngroup.com/articles/response-times-3-important-limits/> (accessed 2026-12-23).
- [S30] PatternFly (Red Hat), "AI color guidelines," <https://www.patternfly.org/ai/guidelines/color> (accessed 2026-12-23).
- [S31] Carbon Design System (IBM), "Carbon for AI," <https://carbondesignsystem.com/guidelines/carbon-for-ai/> (accessed 2026-12-23).
- [S32] Sentry, "Replay Details," <https://docs.sentry.io/product/explore/session-replay/web/replay-details> (accessed 2026-12-23).
- [S33] Firefox Extension Workshop, "Onboard, upboard, and offboard users," 2022-10-18, <https://extensionworkshop.com/documentation/develop/onboard-upboard-offboard-users/> (accessed 2026-12-23).
- [S34] Chrome for Developers, "chrome.action," <https://developer.chrome.com/docs/extensions/reference/api/action> (accessed 2026-12-23).
- [S35] Braille Institute, "Atkinson Hyperlegible Next licence," <https://raw.githubusercontent.com/google/fonts/main/ofl/atkinsonhyperlegiblenext/OFL.txt> (accessed 2026-12-23).
- [S36] PkgPulse, "Storybook 8 vs Ladle vs Histoire," 2026-03-08, <https://www.pkgpulse.com/guides/storybook-8-vs-ladle-vs-histoire-2026> (accessed 2026-12-23).
- [S37] Ladle, "@ladle/react 5.1.1 package," 2025-11, <https://www.npmjs.com/package/@ladle/react> (accessed 2026-12-23).
- [S38] Histoire, "histoire 1.0.0-beta.7 package," 2026-12, <https://www.npmjs.com/package/histoire> (accessed 2026-12-23).

## recommendation

Decided since this was written: [the look](../../decisions/2026-12-23-look-and-colors.md), and [Storybook on GitHub Pages](../../decisions/2026-12-23-storybook-playground.md) as the playground.

Then build in this order:

1. The theme and about ten base components in Storybook, with automatic accessibility checks.
2. The report view with the fix panel and the confirm screen.
3. First run with the sample report, then the tour.
4. The extension welcome page, after testing the shortcuts on Windows, macOS and Linux.

Test with about five QA people and engineers before adding polish. Measure whether they reach a first useful report, not whether they finish the tour. Ask them what the colors mean without telling them.

What would change this advice: people who cannot say whose turn it is, a tour that takes more than two days to build, or an extension style that changes the page under test.
