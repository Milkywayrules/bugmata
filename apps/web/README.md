# Web app

Where people read reports, fix them and have the last word. React, TanStack Router and Query, and the components from `packages/ui`. AGPL-3.0.

| Path | What it holds |
| --- | --- |
| `src/routes/` | One file for each page. The file name is the address, and `routeTree.gen.ts` is made from them |
| `src/routes/_app.tsx` | The frame around every page that needs a signed-in person |
| `src/lib/queries.ts` | Every question that the app asks the API |
| `src/lib/auth.ts` | Sign-in and sign-out |
| `src/components/report-view.tsx` | One report on screen. The real page and the sample both use it |
| `src/components/first-steps.tsx` | What a new person does first. Ticks come from the API, and it goes away for good when a report is in |
| `src/lib/tour.ts` | Whether the tour is open, and what this person did with it. Help starts it, and `data-tour` marks what it points at |
| `server.ts` | Sends the built files with their headers on a real server |
| `src/components/actions.tsx` | What a person may do with a report. The server decides, and this only shows it |

## Run and test

`bun run dev` in the root folder starts everything. Sign in with any address, and read the code in `.dev/mail/`.

`bun run test:browser` here needs `bun ../../scripts/dev-services.ts` and `bun run build` first. It uses ports 4600 and 4601, so stop the development servers.

## Links to other pages

These are settings of the build, so a server image takes them as `--build-arg`. A step without its link says so, or leaves the button out.

| Setting | What it is |
| --- | --- |
| `VITE_CHROME_STORE_URL`, `VITE_FIREFOX_STORE_URL` | The store page of the extension |
| `VITE_PRACTICE_URL` | A practice shop that new people may break, from [apps/practice](../practice/README.md) |

## Rules

- Whatever serves the built files must send the headers in `security-headers.ts`. `server.ts` does.
- Everything under `untrusted` in a report is drawn as plain text. Never as HTML, and never as a link that a person can open without seeing where it leads.
- The API is on the same address under `/api`. The app holds no token.
- A page asks the API through `queries.ts`, so that one place knows how long an answer stays fresh.

## Not here yet

Comparing before and after, assigning and handing over, a place to set your name, invitations, connecting the extension and the CLI, and settings.
