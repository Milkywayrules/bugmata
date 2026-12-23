# Hosting

Four images from one [Dockerfile](Dockerfile), and a proxy in front. This guide uses Coolify, but nothing in the images depends on it.

```mermaid
flowchart LR
  P[Person] --> X[Proxy]
  X -->|/| W[web]
  X -->|/api| A[api]
  A --> D[(PostgreSQL)]
  K[worker] --> D
  P <-->|files, with a signed link| F[(File storage)]
  K --> F
  O[ops] -->|every hour| D
  O -->|encrypted backup| B[(Backup storage)]
  O -->|every week| C[(Second provider)]
  A & K & O -.->|sign of life| H[Alert service] -.->|mail| Y[Owner]
```

| Image | What it does | Reached by |
| --- | --- | --- |
| `web` | Sends the web app and its security headers | `https://<domain>`, port 4600 |
| `api` | Answers requests | `https://<domain>/api`, port 4601 |
| `worker` | Brings the database up to date, then deletes what has expired | Nobody |
| `ops` | Makes backups, tests them and looks at the site from outside | Nobody |

They may start in any order. The API waits up to five minutes until the worker has updated the database.

## Try it on your machine

```sh
bun deploy/test/run.ts
```

This builds the images and runs a whole staging setup with stand-ins for the proxy, storage, email and alerts. It signs in, sends a report, makes a backup, restores it and breaks something to see the alert. It needs Docker and takes a few minutes the first time. CI runs it for every change to the images.

## Set up a server

Staging and production each get their own domain, database, buckets, keys and secrets, so that a mistake in one never reaches the other. Put secrets into Coolify only.

1. Create a PostgreSQL 18 database. Keep it closed to the internet.
2. Create two private buckets, one for files and one for backups, each with a key that opens only that bucket. Give the bucket for files the rule in [bucket-cors.json](bucket-cors.json). It allows uploads from any origin, because Firefox gives each installed extension a random address. The signed link is what protects an upload: it fits one file and lasts 15 minutes.
3. Make the key for backups with `docker run --rm <ops image> backup-key`. Save it in a password manager too. Without it, no backup can be read.
4. Create one Docker Image application for each image, with the variables below. Do not map ports to the host or set a container name, because Coolify could then not replace a version without a pause.
5. Give `web` the domain `https://<domain>` and `api` the domain `https://<domain>/api`. For `api`, choose **Advanced > Proxy > Path prefixes > Keep paths as-is**.
6. Start `worker`, then the other three.
7. In the alert service, set how long each check may stay silent, see [Alerts](#alerts).

### Variables

| Name | web | api | worker | ops | Value |
| --- | --- | --- | --- | --- | --- |
| `APP_ENV` | ✓ | ✓ | ✓ | ✓ | `staging` or `production` |
| `S3_ENDPOINT` | ✓ | ✓ | ✓ | | Address of the file storage, with `https` |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | | ✓ | ✓ | | Bucket for files and its key |
| `S3_REGION` | | ✓ | ✓ | | Only if the storage needs one |
| `PUBLIC_URL` | | ✓ | | ✓ | `https://<domain>` |
| `HEARTBEAT_URL` | | ✓ | ✓ | ✓ | `https://hc-ping.com/<ping key>` |
| `DATABASE_URL` | | ✓ | ✓ | | `postgres://usetarsee_app:<password 1>@<host>:5432/<database>` |
| `DATABASE_WORKER_URL` | | | ✓ | | The same with `usetarsee_worker:<password 2>` |
| `DATABASE_BACKUP_URL` | | | ✓ | ✓ | The same with `usetarsee_backup:<password 3>` |
| `DATABASE_ADMIN_URL` | | | ✓ | | The address that Coolify shows for the database |
| `AUTH_SECRET` | | ✓ | | | 32 random characters or more |
| `SMTP_URL`, `MAIL_FROM` | | ✓ | | | `smtps://<user>:<password>@<host>:465`, `usetarsee <hello@<domain>>` |
| `MAIL_PER_DAY` | | ✓ | | | What the mail provider allows in a day |
| `TRUSTED_IP_HEADER` | | ✓ | | | `x-real-ip`. Coolify's proxy overwrites it, whatever the caller sends |
| `EXTENSION_REDIRECTS` | | ✓ | | | Addresses of our extensions. Leave it out in production until the first upload to a store, which gives the address. Until then only the CLI can connect |
| `BACKUP_KEY` | | | | ✓ | From step 3 |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | | | | ✓ | Bucket for backups and its key |
| `BACKUP_COPY_S3_…`, the same four | | | | ✓ | The second provider. Leave all four out until you have one |

Passwords 1 to 3 are new, and letters and digits are enough. The worker creates these three roles, or changes their passwords. It holds the administrator's address only while it updates the database.

If a service such as a content delivery network stands in front of the proxy, `x-real-ip` holds that service's address, and everyone shares one limit. Then change `TRUSTED_IP_HEADER` first.

## New versions

`.github/workflows/images.yml` tests the images on every change. On `main` it can also publish them, as `ghcr.io/<repository>:<image>-<commit>` and `:<image>-staging`. It does that only when the repository variable `PUBLISH_IMAGES` is `true`.

- **Staging** uses the `-staging` tags. When the secrets `DEPLOY_URL` and `DEPLOY_TOKEN` are set in the GitHub environment `staging`, a merge updates it. The address is `https://<coolify>/api/v1/deploy?uuid=<worker>,<api>,<web>,<ops>`, and the token may only have the permission `deploy`.
- **Production** uses the tags of one commit that worked on staging. The owner puts them into Coolify by hand.
- **Going back** means putting in the tags of the commit before. The database stays as it is, which works because each migration also fits the version before.

## Alerts

Each part sends a sign of life to the alert service. The service writes to the owner when a part reports a failure or falls silent, so it also notices when the whole server is gone. Checks appear by themselves after the first sign.

| Check | Comes every | Period | Grace | Silent or failed means |
| --- | --- | --- | --- | --- |
| `<env>-site` | 5 minutes | 5 minutes | 10 minutes | The site does not open through the proxy |
| `<env>-api` | 5 minutes | 5 minutes | 10 minutes | The API is down, or its log has new errors |
| `<env>-worker` | hour | 1 hour | 1 hour | Expired reports are not deleted |
| `<env>-backup` | hour | 1 hour | 1 hour | No new backup, or a restore test failed |

Only the name of the part leaves our server. The log in Coolify has the details, one line of JSON for each event. Also turn on Coolify's own notifications for failed deployments, a full disk and a server that does not answer.

## Backups

`ops` stores a full copy of the database every hour for 7 days, and one a week with the second provider for 35 days. Each is encrypted before it leaves the server. Once a week it restores the newest one into a database that exists only for the test, and compares the numbers of rows.

- Files in reports are not in the backup. Keep them safe with the provider's own protection.
- Something deleted stays in backups until these expire, 35 days at most.
- The key for the bucket can also delete. If the storage can lock files, lock `hourly/` for 6 days and `weekly/` for 34 days, so that a stolen key cannot remove them.
- Coolify's own backups are not encrypted, so we do not use them. Coolify's `APP_KEY` is not in our backup either, so save it in the password manager.

### Restore

1. Stop `api`, `worker` and `ops`.
2. Create a new, empty PostgreSQL 18 database.
3. Look in the bucket for the newest file under `hourly/`, such as `hourly/<time>.dump.age`. A file whose name starts with `weekly/` comes from the second provider.
4. Run the `ops` image with its variables, plus `DATABASE_ADMIN_URL` with the new database, and the command `restore <file>`. It refuses a database that already holds something.
5. Put the new database into the variables of all parts, and start `worker`, then the others.
