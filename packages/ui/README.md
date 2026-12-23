# @usetarsee/ui

The look of usetarsee: theme, components and the Storybook playground. AGPL-3.0.

```tsx
import "@usetarsee/ui/styles.css";
import { Button } from "@usetarsee/ui/button";
```

`src/styles.css` is the one source of colors, type and corners. It started as the [approved theme](../../docs/decisions/2026-12-23-look-and-colors.md).

| Command | What it does |
| --- | --- |
| `bun run storybook` | Opens the playground on port 4606 |
| `bun run build` | Builds it as a static website |
| `bun run test:browser` | Checks the built playground: every story in both themes for accessibility, and the keyboard |

## Rules

- **One meaning for each strong color.** Yellow is a person's turn or the main action, indigo is AI, red-orange is the bug. A word and an icon always say the same.
- **Change a token before a component.** A color outside the tokens means that a token is missing.
- **Base UI only.** Use `render` where Radix has `asChild`. The linter refuses Radix.
- **Every component has a story.** The tests run on stories, so a component without one is not checked.
- **Focus uses one outline**, set in `styles.css`. Do not remove it or add rings to a component.

## Adding a component from shadcn/ui

The site that its command needs is blocked in our cloud containers. Take the file from `apps/v4/registry/bases/base/ui/` in the shadcn/ui repository, and replace each `cn-…` class with the classes that `apps/v4/registry/styles/style-vega.css` lists for it.

Inside the extension's own pages these components work as they are. Inside a page that is being recorded they need more care: popups render outside the shadow root unless you pass a container, and `rem` follows the page.
