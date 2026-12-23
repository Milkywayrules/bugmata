# We make our own encrypted backups and watch the server with signs of life

- Status: accepted
- Decided by: captain

A fourth image, `ops`, stores an encrypted copy of the database every hour and tests one restore a week. Every part tells a service outside our server that it still works. The [hosting guide](../../deploy/README.md) has the details.

## Why

- Coolify can back up a database, but its documentation names no encryption and no restore test. A backup holds everything that customers captured.
- An alert from the server itself does not arrive when the server is gone. Silence always gets noticed.
- One kind of alert covers the site, the API, the worker and the backups, so there is one account to look after.

## What we rejected

- **A monitoring stack on our server.** It needs care of its own and fails together with the server.
- **An error tracking service.** Captured data could end up in it. Our log says which kind of error happened, and the alert says that there is one.
- **Uptime services with a free plan for personal projects only.** We are not one.

## What would make us reopen this

- An hour of lost work is too much, so we need continuous backups.
- The database is so large that a full copy takes longer than a few minutes.
- Finding the reason for an error takes too long with the log alone.
