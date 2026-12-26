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

Staging and production each get their own domain, database, buckets, keys and secrets, so that a mistake in one never reaches the other. Put secrets into Coolify and your password manager only.

Go through the steps in this order. When you see something else than the last line of a step says, stop there and look in [When something is wrong](#when-something-is-wrong).

1. **Make the secrets.** [Variables](#variables) has the command for each one. Save them in a password manager right away. Without `BACKUP_ENCRYPTION_KEY`, no backup can be read.
   - You see: one long line for each command.
2. **Create a PostgreSQL 18 database.** Keep it closed to the internet.
   - You see: Coolify shows it as running, with an address that starts with `postgres://`.
3. **Create two private buckets**, one for files and one for backups, each with a key that opens only that bucket and may read, write and delete. Give the bucket for files the rule in [bucket-cors.json](bucket-cors.json). It allows uploads from any origin, because Firefox gives each installed extension a random address. The signed link is what protects an upload: it fits one file and lasts 15 minutes.
   - You see: the ID and the secret of each key. Most services show the secret only once.
4. **Get a login from your mail provider and a ping key from the alert service.** Add the DNS records that the mail provider asks for.
   - You see: the provider calls your domain verified.
5. **Create one Docker Image application for each image**, with the variables of its column in [Variables](#variables). Do not map ports to the host or set a container name, because Coolify could then not replace a version without a pause. Under **Ports Exposes**, enter 4600 for `web` and 4601 for `api`, because Coolify assumes 80.
   - Turn on the health check of Coolify for these two, or it stops the old version before the new one works: host `127.0.0.1` for both, path `/` and port 4600 for `web`, path `/api/health`, port 4601 and a start period of 300 seconds for `api`.
   - Leave it off for `worker` and `ops`, which have no port.
6. **Give `web` the domain** `https://<domain>` and `api` the domain `https://<domain>/api`. For `api`, choose **Advanced > Proxy > Path prefixes > Keep paths as-is**.
7. **Start `worker`** and open its log.
   - You see: `The database is up to date.`, then lines with `"what":"started"`, `storage ok` and `alerts ok`.
8. **Start `api`** and open its log.
   - You see: `mail ok`, `storage ok`, `"what":"started"` and `alerts ok`.
9. **Start `web` and `ops`**, and open `https://<domain>`.
   - You see: the sign-in page. Sign in with your own address, because only a real mail shows that the provider accepts `MAIL_FROM`.
10. **In the alert service, set how long each check may stay silent**, see [Alerts](#alerts).
    - You see: four checks after an hour at most, all of them up.

After you change a value, deploy that application again. A restart alone can keep the old value.

### Variables

A tick shows which application needs it. Leave out what the table calls optional, and add nothing that is not in it.

| Name | web | api | worker | ops | Value | Where it comes from |
| --- | --- | --- | --- | --- | --- | --- |
| `APP_ENV` | ✓ | ✓ | ✓ | ✓ | `staging` or `production` | You choose |
| `APP_PUBLIC_URL` | | ✓ | | ✓ | `https://<domain>` | Step 6 |
| `DB_APP_URL` | | ✓ | ✓ | | `postgres://bugmata_app:<password 1>@<host>:5432/<database>` | `openssl rand -hex 24` for the password. Host and database stand in `DB_ADMIN_URL` |
| `DB_WORKER_URL` | | | ✓ | | The same with `bugmata_worker:<password 2>` | The same command again |
| `DB_BACKUP_URL` | | | ✓ | ✓ | The same with `bugmata_backup:<password 3>` | The same command again |
| `DB_ADMIN_URL` | | | ✓ | | `postgres://<administrator>:<password>@<host>:5432/<database>` | The internal address that Coolify shows for the database |
| `S3_FILES_ENDPOINT` | ✓ | ✓ | ✓ | | `https://<host>`, without the name of the bucket | The page of the bucket for files |
| `S3_FILES_BUCKET` | ✓ | ✓ | ✓ | | Name of the bucket for files | Step 3 |
| `S3_FILES_ACCESS_KEY_ID`, `S3_FILES_SECRET_ACCESS_KEY` | | ✓ | ✓ | | The key of that bucket | Step 3 |
| `S3_FILES_REGION` | | ✓ | ✓ | | Optional, only if the storage needs one | The page of the bucket |
| `S3_BACKUPS_ENDPOINT`, `S3_BACKUPS_BUCKET`, `S3_BACKUPS_ACCESS_KEY_ID`, `S3_BACKUPS_SECRET_ACCESS_KEY` | | | | ✓ | The same for the bucket for backups, with its own key | Step 3 |
| `S3_BACKUPS_REGION` | | | | ✓ | Optional, only if the storage needs one | The page of the bucket |
| `S3_BACKUPS_COPY_…`, the same five | | | | ✓ | Optional. Set all of them or none | A bucket with a second provider |
| `AUTH_SECRET` | | ✓ | | | 32 random characters or more. A new one signs everybody out | `openssl rand -hex 32` |
| `AUTH_TRUSTED_IP_HEADER` | | ✓ | | | `x-real-ip` | Always this with Coolify's proxy, which overwrites it, whatever the caller sends |
| `AUTH_EXTENSION_REDIRECTS` | | ✓ | | | Optional, see [below](#addresses-of-the-extension) | The ids of our extensions |
| `MAIL_SMTP_URL` | | ✓ | | | `smtps://<user>:<password>@<host>:465` | The SMTP page of the mail provider. For some, the password is an API key |
| `MAIL_FROM` | | ✓ | | | `bugmata <hello@<domain>>` | You choose, at a domain that the mail provider has verified |
| `MAIL_PER_DAY` | | ✓ | | | Optional. A number | What your plan with the mail provider allows in a day |
| `BACKUP_ENCRYPTION_KEY` | | | | ✓ | Starts with `AGE-SECRET-KEY-` | `docker run --rm <ops image> backup-key` |
| `HEALTHCHECKS_PING_URL` | | ✓ | ✓ | ✓ | `https://hc-ping.com/<ping key>` | The ping key in the settings of the project at the alert service. The parts start without it, but then nobody hears of a failure |

- **Where to run the commands:** in any terminal, or in the terminal of the server in Coolify. `docker run` needs a machine with Docker.
- **Special characters:** the commands give only letters and digits. In an address, any other character of a password must be written in its encoded form, such as `%40` for `@`.
- **Roles in the database:** the worker creates the three roles, or changes their passwords. It holds the administrator's address only while it updates the database.
- **Names:** the first word of a name says which part it belongs to, the next what it is for, the last what it is. A new setting [follows this too](../docs/decisions/2026-12-25-names-of-settings.md).
- **`APP_COMMIT`** comes with the image and says which code runs. Do not set it.

If a service such as a content delivery network stands in front of the proxy, `x-real-ip` holds that service's address, and everyone shares one limit. Then change `AUTH_TRUSTED_IP_HEADER` first.

### Addresses of the extension

`AUTH_EXTENSION_REDIRECTS` lists where a sign-in may return to. Put a comma between the addresses, start each with `https://` and end it with `/`. Each must match letter for letter:

```text
https://<id in the Chrome store>.chromiumapp.org/,https://<id for Firefox>.extensions.allizom.org/
```

In the console of the extension's background page, `chrome.identity.getRedirectURL()` shows the exact address. In Firefox it is `browser.identity.getRedirectURL()`.

- **Staging** uses the two addresses in [dev-env.ts](../scripts/dev-env.ts), because our own builds have these ids.
- **Production** leaves it out until the first upload to a store, which gives the address. Until then only the CLI can connect. It does not start with the ids for development, because anyone can build an extension with those.

### When something is wrong

Open the log of the part that has the problem. Each line is JSON, and `message` says what happened.

| You see | It means | Do this |
| --- | --- | --- |
| The part starts again and again, and the log says `"what":"settings"` | `problems` in that line names every setting that is wrong or missing | Correct all of them, then deploy again |
| `… is an old name` | A setting from before 25 December 2026 is still there | Delete it, and set the [new name](../docs/decisions/2026-12-25-names-of-settings.md) |
| `S3_FILES_ENDPOINT is missing or is not an https address` in `web` | `web` needs the address and name of the bucket too | Add both to `web` |
| `mail refused: 535` | The mail server does not accept the user or password | Make a new key at the mail provider and correct `MAIL_SMTP_URL`. Look for encoded characters |
| `mail ok`, but no mail arrives, and the log says `code-mail` | The login works, but the provider refuses `MAIL_FROM` or the recipient | Verify the domain at the provider, and use it in `MAIL_FROM` |
| `mail not reached: 4…` | The mail server answered, and said to try later | Wait. Look at the status page of the provider if it stays |
| `mail not reached` with a word | No answer from the mail server | Check host and port in `MAIL_SMTP_URL`. Some servers block port 465, then use `smtp://…:587?requireTLS=true` |
| `storage refused: 403 …` | The key is wrong, belongs to another bucket, or may only read | Compare the ID, secret and name of the bucket. Make a key that may read, write and delete |
| `storage refused: 404 NoSuchBucket` | There is no bucket with this name | Correct `S3_FILES_BUCKET`, and take the name out of `S3_FILES_ENDPOINT` |
| `storage not reached` | No answer from the storage | Check `S3_FILES_ENDPOINT` |
| `alerts refused: 404` | The ping key is wrong | Copy the ping key again into `HEALTHCHECKS_PING_URL` of all three parts |
| `alerts not reached` | No answer from the alert service | Check the address in `HEALTHCHECKS_PING_URL`. If it is right, wait for the next sign |
| `alerts are off` | `HEALTHCHECKS_PING_URL` is missing | Add it, or nobody hears of a failure |
| `database refused: 28P01` in `worker` | The password of the administrator is wrong | Copy the address from Coolify into `DB_ADMIN_URL` again. Another word there, such as `ECONNREFUSED`, means that the database did not answer |
| `password authentication failed` | The password in an address is not the one of the database | Use the same `DB_APP_URL` in `api` and `worker`, and the same `DB_BACKUP_URL` in `ops` and `worker`. Deploy `worker` first, because it sets the passwords |
| `api` is not healthy for minutes, and has no `started` line | It waits for the worker to update the database | Look in the log of `worker` |
| The page opens, but signing in fails at once | The address in the browser is not `APP_PUBLIC_URL`, or `/api` does not reach the API | Compare the address, then look at step 6 |
| `trusted-ip-header-unusable`, and no code is sent | The proxy does not pass on the caller's address | Set `AUTH_TRUSTED_IP_HEADER` to `x-real-ip` |
| The extension cannot connect: "This server does not know the program" | Its address is not in `AUTH_EXTENSION_REDIRECTS`, or not letter for letter | See [Addresses of the extension](#addresses-of-the-extension) |
| Pictures and videos do not upload | The bucket has no rule for browsers | Give it the rule in [bucket-cors.json](bucket-cors.json) |

The checks of mail, storage and alerts run once at each start. A failed one never stops a part, so correct the value and deploy again.

### Move to another address

Keep the old address until the new one works. Only one address at a time can sign people in: the one in `APP_PUBLIC_URL`.

1. Save every value of all four applications in the password manager, above all `AUTH_SECRET`, `BACKUP_ENCRYPTION_KEY` and Coolify's `APP_KEY`. You see: each secret in the password manager, not only in Coolify.
2. Point the DNS of the new address to the server. You see: a lookup of the new name gives the server's address.
3. Add the new domain to `web` and `api` **next to** the old one, as in step 6 of the setup, and deploy both. You see: the sign-in page under both addresses, without a warning about the certificate.
4. Change `APP_PUBLIC_URL` in `api` and `ops`, and deploy both. You see: `"what":"started"` in both logs.
5. Sign in at the new address, open a report with a picture and send yourself an invitation. You see: the link in that mail has the new address.
6. Connect the extension and the CLI again, with the new address. Everybody has to sign in again, so tell them.
7. Ask everybody to open **Connections** and end their own connections from before the move, because nobody can do that for somebody else. A program that nobody connected again still sends its token to the old address.
8. Only now remove the old domain from `web` and `api`, and then its DNS record. You see: the check `<env>-site` stays up. Keep the domain itself registered for a year, the longest that a token can last, so that nobody else gets those requests.

To go back before step 8, put the old address into `APP_PUBLIC_URL` again. If the sender of mails changes too, let the mail provider verify the new domain before you change `MAIL_FROM`.

## New versions

`.github/workflows/images.yml` tests the images on every change. On `main` it can also publish them, as `ghcr.io/<repository>:<image>-<commit>` and `:<image>-staging`. It does that only when the repository variable `PUBLISH_IMAGES` is `true`.

- **Staging** uses the `-staging` tags. When the secrets `DEPLOY_URL` and `DEPLOY_TOKEN` are set in the GitHub environment `staging`, a merge updates it. Let this environment accept only the branch `main`, or anyone who can push a branch can read its secrets. The address is `https://<coolify>/api/v1/deploy?uuid=<worker>,<api>,<web>,<ops>`, and the token may only have the permission `deploy`.
- **Production** uses the tags of one commit that worked on staging. The owner puts them into Coolify by hand.
- **Which version runs** stands in the log of `api`, `worker` and `ops` as `commit`, and after the `+` in `https://<domain>/api/v1/meta`.
- **Going back** means putting in the tags of the commit before. The database stays as it is, which works because each migration also fits the version before. Versions from before 25 December 2026 use [other names for settings](../docs/decisions/2026-12-25-names-of-settings.md). To go back that far, swap the names. Never keep both, because an old name can leave the password of the database owner in the worker.

### Updates of packages and images

Every Monday, Dependabot proposes updates that are at least three days old, see [dependabot.yml](../.github/dependabot.yml). It groups them by packages, GitHub actions, server images, and services for development. A new major version of a package comes alone. Review them like any other change. It never proposes a new major version of PostgreSQL, because the database has to move at the same time.

## Alerts

Each part sends a sign of life to the alert service. The service writes to the owner when a part reports a failure or falls silent, so it also notices when the whole server is gone. Checks appear by themselves after the first sign.

| Check | Comes every | Period | Grace | Silent or failed means |
| --- | --- | --- | --- | --- |
| `<env>-site` | 5 minutes | 5 minutes | 10 minutes | The site does not open through the proxy |
| `<env>-api` | 5 minutes | 5 minutes | 10 minutes | The API is down, or its log has new errors |
| `<env>-worker` | hour, and at each start | 1 hour | 1 hour | Expired reports are not deleted |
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
