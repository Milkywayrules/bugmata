# The code is one Bun workspace built around a shared contract

- Status: accepted
- Decided by: captain, within the [approved stack](2026-12-23-stack-security-hosting.md)

```mermaid
flowchart TD
  C[packages/contract<br/>format, status rules, client]
  U[packages/ui<br/>design system]
  A[apps/api] --> C
  W[apps/web] --> C
  W --> U
  E[apps/extension] --> C
  E --> U
  L[packages/cli] --> C
```

| Decision | Why |
| --- | --- |
| The contract holds the report format, the status rules and the routes. The OpenAPI file and the client are made from it. | The parts can be built side by side and cannot drift apart. |
| The contract and the CLI are Apache-2.0, and the rest is AGPL-3.0. A check refuses an import in the wrong direction. | People can build the CLI into their tools. |
| The web app and the API share one address, with the API under `/api`. | The session cookie never crosses sites, so no cross-origin rules are needed. |
| `bun test` runs unit and API tests, and Playwright runs browser tests. | One runner for each kind of test. |
| API tests use a real PostgreSQL and a real S3 server, each file with its own database. | Row security and signed uploads cannot be tested with fakes. |
| Files expire, and the report stays and says which files are gone. The worker looks every hour. | It follows the rule for [rejected fixes](2026-12-23-when-qa-rejects-a-fix.md). One hourly job is simpler than a job for each file. |
| All email goes through SMTP, also with Resend. | Self-hosters can use any provider, and we have one path to test. |
| The colors and type live in `packages/ui/src/styles.css`. | One source for the web app, the extension and Storybook. |

## What we rejected

- **Vitest beside `bun test`:** a second runner without a need for it.
- **Shared types without a schema:** the server must check what it receives, and the extension can be older than the server.
- **An address of its own for the API:** it needs cross-origin rules and a cookie that several sites can use.

## What would make us reopen this

- Someone needs to run the API and the web app on different sites.
- The contract becomes too large to load in the extension.
