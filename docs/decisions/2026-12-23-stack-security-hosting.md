# Build usetarsee as a TypeScript monorepo on Bun and PostgreSQL, with masked capture and separate web, API and worker

- Status: accepted
- Decided by: owner

## What we decided

- The stack, security, workspace and plan rules, and hosting in the [research brief](../research/stack-security-hosting/deep-research-brief.md).
- Bun everywhere: packages, builds, unit tests, the API and the worker. The CLI is built with Bun but also runs on Node.
- In Firefox, QA records one window as video. In Chrome, one tab.
- No page recording in release 1. It was offered on the approval card, and the owner chose the window video.

## Why

The parts work together in our own tests, one language covers the web app, API, extension and CLI, and PostgreSQL is the only service that a self-hoster must run besides the app and file storage. Bun passed the same checks as Node and used less memory in a short load test. The full reasoning, sources and open tests are in the [research brief](../research/stack-security-hosting/deep-research-brief.md).

## What we rejected

- Plans tied to an account or a company, because one person must be able to pay and later grow into a team. The workspace holds the plan.
- Node as the runtime. It is the more mature choice and stays the fallback, so Bun's own functions are used only where the server starts.
- Redis, because PostgreSQL can run the job queue.
- Next.js, because it adds a second server beside the API.
- `chrome.debugger`, because of its warning bar and because it cannot be optional.
- MCP in the first release, because the CLI covers people, AI agents and CI.
- MinIO for self-hosters, because it is no longer maintained.

## What would make us reopen this

- Bun crashes, leaks memory or lacks something we need, and we can't work around it.
- Video fails its test in Chrome or Firefox, or window videos keep showing private content.
- A serious new flaw appears in the parts of Better Auth that we use.
