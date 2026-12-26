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
| `src/routes/` | One function for each route in `@bugmata/contract/routes` |
| `src/reports/` | How a report is stored, shown and moved on |
| `src/actor.ts` | The one door to the data. Every route calls `enter` and uses the `run` it returns |
| `src/auth.ts` | Sessions. Better Auth is used here and in `sign-in.ts`, and nowhere else |
| `src/sign-in.ts` | Sign-in with a code by email |
| `src/db/schema.ts` | Tables. `migrations/0001_access.sql` says who may touch which row |
| `src/jobs.ts` | Work for the worker |
| `src/check.ts` | Asks mail and storage at each start whether they take our key |
| `src/server.ts` | The only file that needs Bun's server |
| `src/ops/` | Backups, tests of them, and a look at the site from outside |

## Run and test

`bun run dev` in the root folder starts everything. `bun test` here needs `bun ../../scripts/dev-services.ts` first. Each test file gets its own new database.

## Change the database

1. Edit `src/db/schema.ts` and run `bun run new-migration --name <what-changed>`.
2. A new table is closed to the API and the worker. Turn on row security and add its policy and grants by hand in the migration. A test fails when a table has no row security.
3. A migration must also work with the previous version of the app, because a rollback restores the app and not the database.

## Settings

`src/config.ts` lists every environment variable and refuses to start when one is wrong. One line in the log then names all of them. In staging and production, it also refuses while an [old name](../../docs/decisions/2026-12-25-names-of-settings.md) still has a value. `APP_ENV` is `development`, `staging` or `production`. The API signs in to PostgreSQL as `bugmata_app` and the worker as `bugmata_worker`. The backups read as `bugmata_backup`. `bun run migrate` creates these roles from the passwords in their addresses, the last one only when `DB_BACKUP_URL` is set.

The [hosting guide](../../deploy/README.md) says which part needs which variable.

## Log and alerts

In the API, the worker and `ops`, use `log` from `src/log.ts`, never `console`. It writes one line of JSON. Only commands that a person or the start of a container runs once, such as `migrate`, print plain text, except about wrong settings. When `HEALTHCHECKS_PING_URL` is set, the level `error` also raises an alert, so keep it for something that a person must look at. Never log a captured value, an email address or a secret.

At each start, the API checks mail, storage and alerts, and the worker checks storage and alerts. Each gives one line, such as `mail refused: 535`. A refused key for mail or storage also raises an alert. Nothing here stops the start.

## Sign-in

A code works only in the browser that asked for it, which holds a secret in a cookie. So someone who knows an address can neither replace a code nor use up its three tries. After sign-in, the browser keeps a signed note for this address. Browsers with that note share a limit for new codes that only someone on the same network can use up. A new browser shares the limits of the address and of its network, so a flood of requests can still make it wait.

## Limits

`src/limits.ts` holds every limit for a person or an address. The counters live in PostgreSQL, so they also hold with several API servers.

`AUTH_TRUSTED_IP_HEADER` names the header in which your proxy puts the caller's address, such as `x-real-ip`. The proxy must overwrite what the caller sends. Staging and production do not start without it, and send no code when it holds no address or more than one. Otherwise one caller could use up all sign-in emails.

Set `MAIL_PER_DAY` when your mail provider has a daily limit. Invitations stop at 70% of it, so that people can still sign in, and the log then says `mail-limit-near`.

## Who may do what in a workspace

| | Owner | Admin | Member |
| --- | --- | --- | --- |
| Rename it, add projects | Yes | Yes | No |
| Invite, change or remove a member | Yes | Yes | No |
| Invite, change or remove an admin or owner | Yes | No | No |
| Leave | When another owner stays | Yes | Yes |
| Delete a report | Yes | Yes | Only their own |

An invitation belongs to an email address and lasts seven days. Whoever signs in with that address can accept it, so the link in the email holds no secret. It is gone when its sender loses the right to invite. When no email can go out, `email_sent` is false and the invitation still waits for that person behind the sign-in.

The reports of a removed member stay with them until an owner or admin hands them back.

A deleted report is hidden at once. The worker removes it and its files within two hours, because an upload that was already allowed can still be on its way.

The CLI and the extension sign in [through the browser](../../packages/contract/README.md#sign-in-through-the-browser). `AUTH_EXTENSION_REDIRECTS` lists the addresses of our extensions. Without it, only the CLI can sign in this way.

## Not here yet

Moving a project to another workspace, deleting a workspace or an account, plans, and sign-in with Google or GitHub.
