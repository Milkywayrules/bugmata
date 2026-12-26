# @bugmata/ui

The look of bugmata: theme, components and the Storybook playground. AGPL-3.0.

```tsx
import "@bugmata/ui/styles.css";
import { Button } from "@bugmata/ui/button";
```

The playground is made for `https://ui.bugmata.com`. The workflow [playground.yml](../../.github/workflows/playground.yml) puts it on GitHub Pages after each change on `main`, once GitHub Pages is on.

`src/styles.css` is the one source of colors, type and corners. It started as the [approved theme](../../docs/decisions/2026-12-23-look-and-colors.md).

| Command | What it does |
| --- | --- |
| `bun run storybook` | Opens the playground on port 4606 |
| `bun run build` | Builds it as a static website |
| `bun run test:browser` | Checks the built playground: every story in both themes for accessibility, and the keyboard |

`bun run test:browser` uses Chromium. In CI it also runs every test in Firefox, which our cloud containers cannot download.

## What is where

| Import | What it holds |
| --- | --- |
| `@bugmata/ui/<component>` | One component, such as `button` or `tour` |
| `@bugmata/ui/text` | The words that the web app and the extension share |
| `@bugmata/ui/moments` | Puts clicks, requests and console messages on one clock |
| `@bugmata/ui/sample-report` | The invented report that new people open first, and the same report with a fix |
| `@bugmata/ui/report-tour` | The four steps of the report tour |

## The highlight tour

1. Put `data-tour="timeline"`, `events`, `fix` and `confirm` on the parts of the report.
2. Show `TourOffer` until the person takes the tour or says "Not now". Never start it by itself.
3. Open `Tour` from a click, and save what `onEnd` gives you per person, with the id and version of the tour. Do not save `unavailable`.
4. Keep "Show me around" under Help, so that people can run it again. The button in the offer is gone when the tour ends, so pass `returnFocusTo` something that stays on the page. If Help is a menu, that is the button that opens it.

The tour skips a part that is not on the screen. "Screens / Sample report" in the playground shows all of this together.

## Rules

- **One meaning for each strong color.** Yellow is a person's turn or the main action, indigo is AI, red-orange is the bug. A word and an icon always say the same.
- **Change a token before a component.** A color outside the tokens means that a token is missing.
- **Base UI only.** Use `render` where Radix has `asChild`. The linter refuses Radix.
- **Every component has a story.** The tests run on stories, so a component without one is not checked.
- **Say it once.** Text that both apps show goes in `src/text.ts`.
- **Focus uses one outline**, set in `styles.css`. Do not remove it or add rings to a component.

## Adding a component from shadcn/ui

The site that its command needs is blocked in our cloud containers. Take the file from `apps/v4/registry/bases/base/ui/` in the shadcn/ui repository, and replace each `cn-…` class with the classes that `apps/v4/registry/styles/style-vega.css` lists for it.

Inside the extension's own pages these components work as they are. Inside a page that is being recorded they need more care: popups render outside the shadow root unless you pass a container, and `rem` follows the page.
