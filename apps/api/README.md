# API and worker

One code base with two processes. The API answers requests, and the worker deletes files that have expired. Both are AGPL-3.0.

```mermaid
flowchart LR
  R[Request] --> I[actor.ts<br/>who is asking?]
  I --> E[enter: may this token<br/>use this route?]
  E --> T[(One transaction<br/>as this person)]
  T --> P[row security<br/>hides everything else]
```

| Path | What it holds |
| --- | --- |
| `src/routes/` | One function for each route in `@usetarsee/contract/routes` |
| `src/reports/` | How a report is stored, shown and moved on |
| `src/actor.ts` | The one door to the data. Every route calls `enter` and uses the `run` it returns |
| `src/auth.ts` | Sign-in with a code by email. Better Auth is used here and nowhere else |
| `src/db/schema.ts` | Tables. `migrations/0001_access.sql` says who may touch which row |
| `src/jobs.ts` | Work for the worker |
| `src/server.ts` | The only file that needs Bun's server |

## Run and test

`bun run dev` in the root folder starts everything. `bun test` here needs `bun ../../scripts/dev-services.ts` first. Each test file gets its own new database.

## Change the database

1. Edit `src/db/schema.ts` and run `bun run new-migration --name <what-changed>`.
2. A new table is closed to the API and the worker. Turn on row security and add its policy and grants by hand in the migration. A test fails when a table has no row security.
3. A migration must also work with the previous version of the app, because a rollback restores the app and not the database.

## Settings

`src/config.ts` lists every environment variable and refuses to start when one is wrong. `APP_ENV` is `development`, `staging` or `production`. The API signs in to PostgreSQL as `usetarsee_app` and the worker as `usetarsee_worker`. `TRUSTED_IP_HEADER` names the header in which our proxy puts the one address of the caller. Without it there is no limit on sign-in attempts, so a real server refuses to start. `bun run migrate` creates both roles from the passwords in their addresses.

## Not here yet

Invitations, roles that a person can change, deleting a report by hand, a limit on emails for each address and on reports for each person, and sign-in through the browser for the CLI and the extension.
