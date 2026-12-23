import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import type { Database } from "./db/client.ts";
import { assets, reports } from "./db/schema.ts";
import type { Storage } from "./storage.ts";

const CLEAN_UP = "clean-up";
const BATCH = 100;
const UPLOAD_GRACE_HOURS = 24;

/** Runs during the migration, because the worker may not change the job tables. */
export async function createQueues(boss: PgBoss): Promise<void> {
  if (await boss.getQueue(CLEAN_UP)) return;
  await boss.createQueue(CLEAN_UP, {
    policy: "singleton",
    retryLimit: 3,
    retryBackoff: true,
    expireInSeconds: 600,
  });
}

/**
 * Deletes expired reports, and gives up on uploads that never finished. Those stay
 * on the report as gone, so that nobody takes silence for proof. Files go first: when
 * something fails halfway, the row is still there and the next run tries again.
 */
export async function cleanUp(db: Database, storage: Storage, now = new Date()) {
  const removed = { reports: 0, uploads: 0 };

  for (;;) {
    const expired = await db
      .select({ id: reports.id })
      .from(reports)
      .where(lt(reports.expiresAt, now))
      .limit(BATCH);
    if (expired.length === 0) break;
    const ids = expired.map((report) => report.id);
    const files = await db
      .select({ key: assets.storageKey })
      .from(assets)
      .where(inArray(assets.reportId, ids));
    for (const file of files) await storage.remove(file.key);
    const gone = await db
      .delete(reports)
      .where(inArray(reports.id, ids))
      .returning({ id: reports.id });
    removed.reports += gone.length;
  }

  const abandoned = new Date(now.getTime() - UPLOAD_GRACE_HOURS * 60 * 60 * 1000);
  const unfinished = and(
    eq(assets.ready, false),
    isNull(assets.goneSince),
    lt(assets.createdAt, abandoned),
  );
  for (;;) {
    const files = await db
      .select({ id: assets.id, key: assets.storageKey })
      .from(assets)
      .where(unfinished)
      .limit(BATCH);
    if (files.length === 0) break;
    for (const file of files) await storage.remove(file.key);
    await db
      .update(assets)
      .set({ goneSince: now })
      .where(
        inArray(
          assets.id,
          files.map((file) => file.id),
        ),
      );
    removed.uploads += files.length;
  }
  return removed;
}

export async function startJobs(boss: PgBoss, db: Database, storage: Storage): Promise<void> {
  await boss.work(CLEAN_UP, async () => {
    const removed = await cleanUp(db, storage);
    console.log(JSON.stringify({ level: "info", what: "clean-up", ...removed }));
  });
  await boss.schedule(CLEAN_UP, "7 * * * *");
}
