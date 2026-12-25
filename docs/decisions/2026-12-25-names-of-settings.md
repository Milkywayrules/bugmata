# Names of settings say where they belong, what they are for and what they are

- Status: accepted
- Decided by: owner

While setting up staging, the owner had to tell `BACKUP_KEY` from `BACKUPS_KEY`: one locks the backup files, the other opens the bucket. A mix-up like that can leave a backup that nobody can open.

A setting of our server has up to three parts, in this order. It leaves out a part that says nothing new, as in `MAIL_FROM`.

| Part | Says | Examples |
| --- | --- | --- |
| Group | which part of the system it belongs to | `APP`, `DB`, `S3`, `AUTH`, `MAIL`, `BACKUP`, `HEALTHCHECKS` |
| Use | which one of several, if there are several | `FILES`, `BACKUPS`, `WORKER`, `ADMIN` |
| Kind | what the value is, in the words of the service that gives it | `ACCESS_KEY_ID`, `ENCRYPTION_KEY`, `URL` |

- Two names never differ by one letter.
- `KEY` alone is not enough. Say which kind: `ENCRYPTION_KEY`, `ACCESS_KEY_ID`, `API_KEY` or `PING_KEY`.
- The same pattern holds for shared variables in the hosting tool. There the group is the service the value comes from, such as `R2` or `RESEND`.
- `PORT` stays as it is, because hosting tools expect it.
- An old name is not read as a second choice. In staging and production, the API, the worker and the backups do not start while one still has a value, so that no old password stays behind and no alert turns off unseen.
- The web app's server does not look for old names. It holds no secrets, and it does not start without the new ones.
- Every later rename or removal works the same way: add the old name to the list in [config.ts](../../apps/api/src/config.ts), and cover it with a test.

The list of all names is in [the hosting guide](../../deploy/README.md#variables).

## Look again when

- People run bugmata on their own server. Then a new name needs a time in which the old one still works.
