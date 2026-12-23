# Build usetarsee as a TypeScript monorepo on PostgreSQL, with masked capture and separate web, API and worker

- Status: proposed
- Decided by: owner

## Why

The parts work together in our own tests, one language covers the web app, API, extension and CLI, and PostgreSQL is the only service that a self-hoster must run besides the app and file storage. The full reasoning, sources and open tests are in the [research brief](../research/stack-security-hosting/deep-research-brief.md).

## What we rejected

- Plans tied to an account or a company, because one person must be able to pay and later grow into a team. The workspace holds the plan.
- Redis, because PostgreSQL can run the job queue.
- Next.js, because it adds a second server beside the API.
- `chrome.debugger`, because of its warning bar and because it cannot be optional.
- MCP in the first release, because the CLI covers people, AI agents and CI.
- MinIO for self-hosters, because it is no longer maintained.

## What would make us reopen this

Chrome video or the isolated player for page recordings fails its test, or a serious new flaw appears in the parts of Better Auth that we use.
