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

The images must be published first, see [New versions](#new-versions). When the package on GitHub is private, Coolify's server also needs a login for `ghcr.io`.

Staging and production each get their own domain, database, buckets, keys and secrets, so that a mistake in one never reaches the other. Put secrets into Coolify only.

1. Create a PostgreSQL 18 database. Keep it closed to the internet.
2. Create two private buckets, one for files and one for backups, each with a key that opens only that bucket. Give the bucket for files the rule in [bucket-cors.json](bucket-cors.json). It allows uploads from any origin, because Firefox gives each installed extension a random address. The signed link is what protects an upload: it fits one file and lasts 15 minutes.
3. Make the key for backups with `docker run --rm <ops image> backup-key`. Save it in a password manager too. Without it, no backup can be read.
4. Create one Docker Image application for each image, with the variables below. Do not map ports to the host or set a container name, because Coolify could then not replace a version without a pause. Under **Ports Exposes**, enter 4600 for `web` and 4601 for `api`, because Coolify assumes 80.
   - Turn on the health check of Coolify for these two, or it stops the old version before the new one works: host `127.0.0.1` for both, path `/` and port 4600 for `web`, path `/api/health`, port 4601 and a start period of 300 seconds for `api`.
   - Leave it off for `worker` and `ops`, which have no port.
5. Give `web` the domain `https://<domain>` and `api` the domain `https://<domain>/api`. For `api`, choose **Advanced > Proxy > Path prefixes > Keep paths as-is**.
6. Start `worker`, then the other three.
7. In the alert service, set how long each check may stay silent, see [Alerts](#alerts).

### Variables

The first word of a name says which part it belongs to: `APP`, `DB`, `S3`, `AUTH`, `MAIL`, `BACKUP` or `HEALTHCHECKS`. The next says what it is for, the last what it is. A new setting [follows this too](../docs/decisions/2026-12-25-names-of-settings.md).

| Name | web | api | worker | ops | Value |
| --- | --- | --- | --- | --- | --- |
| `APP_ENV` | ✓ | ✓ | ✓ | ✓ | `staging` or `production` |
| `APP_PUBLIC_URL` | | ✓ | | ✓ | `https://<domain>` |
| `DB_APP_URL` | | ✓ | ✓ | | `postgres://bugmata_app:<password 1>@<host>:5432/<database>` |
| `DB_WORKER_URL` | | | ✓ | | The same with `bugmata_worker:<password 2>` |
| `DB_BACKUP_URL` | | | ✓ | ✓ | The same with `bugmata_backup:<password 3>` |
| `DB_ADMIN_URL` | | | ✓ | | The address that Coolify shows for the database |
| `S3_FILES_ENDPOINT` | ✓ | ✓ | ✓ | | Address of the file storage, with `https` |
| `S3_FILES_BUCKET` | ✓ | ✓ | ✓ | | Name of the bucket for files |
| `S3_FILES_ACCESS_KEY_ID`, `S3_FILES_SECRET_ACCESS_KEY` | | ✓ | ✓ | | The key of that bucket |
| `S3_FILES_REGION` | | ✓ | ✓ | | Only if the storage needs one |
| `S3_BACKUPS_ENDPOINT`, `S3_BACKUPS_BUCKET`, `S3_BACKUPS_ACCESS_KEY_ID`, `S3_BACKUPS_SECRET_ACCESS_KEY` | | | | ✓ | Bucket for backups and its key |
| `S3_BACKUPS_REGION` | | | | ✓ | Only if the storage needs one |
| `S3_BACKUPS_COPY_…`, the same five | | | | ✓ | The second provider. Leave them all out until you have one |
| `AUTH_SECRET` | | ✓ | | | 32 random characters or more |
| `AUTH_TRUSTED_IP_HEADER` | | ✓ | | | `x-real-ip`. Coolify's proxy overwrites it, whatever the caller sends |
| `AUTH_EXTENSION_REDIRECTS` | | ✓ | | | Addresses of our extensions. Leave it out in production until the first upload to a store, which gives the address. Until then only the CLI can connect |
| `MAIL_SMTP_URL`, `MAIL_FROM` | | ✓ | | | `smtps://<user>:<password>@<host>:465`, `bugmata <hello@<domain>>` |
| `MAIL_PER_DAY` | | ✓ | | | What the mail provider allows in a day |
| `BACKUP_ENCRYPTION_KEY` | | | | ✓ | From step 3 |
| `HEALTHCHECKS_PING_URL` | | ✓ | ✓ | ✓ | `https://hc-ping.com/<ping key>` |

Passwords 1 to 3 are new, and letters and digits are enough. The worker creates these three roles, or changes their passwords. It holds the administrator's address only while it updates the database.

If a service such as a content delivery network stands in front of the proxy, `x-real-ip` holds that service's address, and everyone shares one limit. Then change `AUTH_TRUSTED_IP_HEADER` first.

## New versions

`.github/workflows/images.yml` tests the images on every change. On `main` it can also publish them, as `ghcr.io/<repository>:<image>-<commit>` and `:<image>-staging`. It does that only when the repository variable `PUBLISH_IMAGES` is `true`.

- **Staging** uses the `-staging` tags. When the secrets `DEPLOY_URL` and `DEPLOY_TOKEN` are set in the GitHub environment `staging`, a merge updates it. Let this environment accept only the branch `main`, or anyone who can push a branch can read its secrets. The address is `https://<coolify>/api/v1/deploy?uuid=<worker>,<api>,<web>,<ops>`, and the token may only have the permission `deploy`.
- **Production** uses the tags of one commit that worked on staging. The owner puts them into Coolify by hand.
- **Going back** means putting in the tags of the commit before. The database stays as it is, which works because each migration also fits the version before. Versions from before 25 December 2026 use [other names for settings](../docs/decisions/2026-12-25-names-of-settings.md). To go back that far, swap the names. Never keep both, because an old name can leave the password of the database owner in the worker.

## Alerts

Each part sends a sign of life to the alert service. The service writes to the owner when a part reports a failure or falls silent, so it also notices when the whole server is gone. Checks appear by themselves after the first sign.

| Check | Comes every | Period | Grace | Silent or failed means |
| --- | --- | --- | --- | --- |
| `<env>-site` | 5 minutes | 5 minutes | 10 minutes | The site does not open through the proxy |
| `<env>-api` | 5 minutes | 5 minutes | 10 minutes | The API is down, or its log has new errors |
| `<env>-worker` | hour | 1 hour | 1 hour | Expired reports are not deleted |
| `<env>-backup` | hour | 1 hour | 1 hour | No new backup, or a restore test failed |

Only the name of the part, and which kinds of errors it had, leave our server. The log in Coolify has the details, one line of JSON for each event. Also turn on Coolify's own notifications for failed deployments, a full disk and a server that does not answer.

## Backups

`ops` stores a full copy of the database every hour for 7 days, and one a week with the second provider for 35 days. Each is encrypted before it leaves the server. Once a week it restores the newest one into a database that exists only for the test, and compares the numbers of rows.

- Files in reports are not in the backup. Keep them safe with the provider's own protection.
- Something deleted stays in backups until these expire after 35 days. While backups fail, nothing expires.
- The key for the bucket can also delete. If the storage can lock files, lock `hourly/` for 6 days and `weekly/` for 34 days, so that a stolen key cannot remove them.
- Coolify's own backups are not encrypted, so we do not use them. Coolify's `APP_KEY` is not in our backup either, so save it in the password manager.

### Restore

1. Stop `api` and `worker`. Leave `ops` running, because it has the key and reaches the database.
2. Create a new, empty PostgreSQL 18 database in the same place as the old one.
3. Look in the bucket under `hourly/` for the newest file from **before the problem**. Backups go on after data is damaged, so the newest one may hold the damage too. The times in the names are UTC. Files older than 7 days are gone from there, but the second provider has one for each week under `weekly/`.
4. Open the terminal of `ops` in Coolify and run this. It refuses a database that already holds something.

   ```sh
   DB_ADMIN_URL='<address of the new database>' bun src/ops/main.ts restore hourly/<time>.dump.age
   ```

5. Put the new database into the variables of all parts. Start `worker`, then the others.
6. Go through what happened after the backup. Members who were removed, roles that were taken away and reports that were deleted since then are back, so change them again. Everyone has to sign in again, and connect the extension and the CLI again. Open invitations are gone, so send them again.
