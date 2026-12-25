import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Encrypter, identityToRecipient } from "age-encryption";
import { S3Client } from "bun";
import type { OpsConfig } from "../config.ts";
import { log } from "../log.ts";
import { type Counts, countRows, runTool, withClient } from "./postgres.ts";
import { testRestore } from "./restore.ts";

const DAY = 24 * 60 * 60 * 1000;
const KEEP_HOURLY = 7 * DAY;
const KEEP_WEEKLY = 35 * DAY;

const TEMP = "ops-";
const mine = new Set<string>();

/** A process that was stopped halfway leaves its folder behind. */
export async function clearTempFolders(): Promise<void> {
  for (const name of await readdir(tmpdir())) {
    if (name.startsWith(TEMP)) await rm(`${tmpdir()}/${name}`, { recursive: true, force: true });
  }
}

/** For a process that is asked to stop, because it then never reaches its `finally`. */
export async function clearMyTempFolders(): Promise<void> {
  for (const folder of mine) await rm(folder, { recursive: true, force: true });
}

/** A folder of our own that is gone afterwards, because it holds data without encryption. */
export async function inTempFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(`${tmpdir()}/${TEMP}`);
  mine.add(folder);
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
    mine.delete(folder);
  }
}

const backupStore = (config: OpsConfig) =>
  new S3Client({
    endpoint: config.S3_BACKUPS_ENDPOINT,
    bucket: config.S3_BACKUPS_BUCKET,
    region: config.S3_BACKUPS_REGION,
    accessKeyId: config.S3_BACKUPS_ACCESS_KEY_ID,
    secretAccessKey: config.S3_BACKUPS_SECRET_ACCESS_KEY,
  });

const copyStore = (config: OpsConfig) =>
  config.S3_BACKUPS_COPY_ENDPOINT
    ? new S3Client({
        endpoint: config.S3_BACKUPS_COPY_ENDPOINT,
        bucket: config.S3_BACKUPS_COPY_BUCKET!,
        region: config.S3_BACKUPS_COPY_REGION,
        accessKeyId: config.S3_BACKUPS_COPY_ACCESS_KEY_ID!,
        secretAccessKey: config.S3_BACKUPS_COPY_SECRET_ACCESS_KEY!,
      })
    : undefined;

/** Monday of this week, so that each week has one name. */
export function weekOf(now: Date): string {
  const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * DAY);
  return monday.toISOString().slice(0, 10);
}

export async function removeOlder(store: S3Client, prefix: string, before: Date): Promise<void> {
  let startAfter: string | undefined;
  for (;;) {
    const page = await store.list({ prefix, ...(startAfter && { startAfter }) });
    const files = page.contents ?? [];
    for (const { key, lastModified } of files) {
      if (lastModified && new Date(lastModified) < before) await store.delete(key);
    }
    if (!page.isTruncated || files.length === 0) return;
    startAfter = files.at(-1)!.key;
  }
}

/** One encrypted copy of the whole database, and what has to happen with it now. */
export async function backUp(config: OpsConfig, now = new Date()) {
  const store = backupStore(config);
  const copies = copyStore(config);
  const week = weekOf(now);
  const key = `hourly/${now.toISOString().replaceAll(":", "-").slice(0, 19)}.dump.age`;

  const count = () => withClient(config.DB_BACKUP_URL, countRows);
  let before: Counts | undefined;
  let after: Counts | undefined;
  await inTempFolder(async (folder) => {
    before = await count();
    await runTool(
      ["pg_dump", "--format=custom", "--no-owner", `--file=${folder}/dump`],
      config.DB_BACKUP_URL,
    );
    after = await count();
    const encrypter = new Encrypter();
    encrypter.addRecipient(await identityToRecipient(config.BACKUP_ENCRYPTION_KEY));
    const sealed = await encrypter.encrypt(Bun.file(`${folder}/dump`).stream());
    await Bun.write(`${folder}/sealed`, new Response(sealed));
    const file = Bun.file(`${folder}/sealed`);
    await store.write(key, file);
    if ((await store.size(key)) !== file.size) throw new Error("The stored backup is not complete");
  });
  // Only after a new one is safe, so that there is always one left.
  await removeOlder(store, "hourly/", new Date(now.getTime() - KEEP_HOURLY));

  const copy = `weekly/${week}.dump.age`;
  if (copies && !(await copies.exists(copy))) {
    await inTempFolder(async (folder) => {
      await Bun.write(`${folder}/sealed`, store.file(key));
      await copies.write(copy, Bun.file(`${folder}/sealed`));
    });
  }
  // Every time, because we promise when deleted data is gone from here too.
  if (copies) await removeOlder(copies, "weekly/", new Date(now.getTime() - KEEP_WEEKLY));

  // A backup that nobody has restored is only a hope.
  const tested = `restore-tests/${week}`;
  const restore = !(await store.exists(tested));
  if (restore) {
    await testRestore(store.file(key), config.BACKUP_ENCRYPTION_KEY, before!, after!);
    await store.write(tested, now.toISOString());
  }
  log({ level: "info", what: "backup", key, restored: restore });
  return { key, restored: restore };
}

export const storedBackup = (config: OpsConfig, key: string) =>
  key.startsWith("weekly/") ? copyStore(config)?.file(key) : backupStore(config).file(key);
