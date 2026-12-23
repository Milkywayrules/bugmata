import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import type { Database } from "./db/client.ts";
import { assets } from "./db/schema.ts";
import { UPLOAD_GRACE } from "./reports/store.ts";
import type { Storage } from "./storage.ts";

const CLEAN_UP = "clean-up";
const BATCH = 100;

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
 * Deletes expired files, and gives up on uploads that never arrived. The rows
 * stay, so that the report can say what is gone and since when. The file goes
 * first: when something fails halfway, the next run tries again.
 */
export async function cleanUp(db: Database, storage: Storage, now = new Date()) {
  const removed = { expired: 0, never_arrived: 0 };
  const givenUp = new Date(now.getTime() - UPLOAD_GRACE);
  const due = and(
    isNull(assets.goneSince),
    or(lt(assets.expiresAt, now), and(eq(assets.ready, false), lt(assets.createdAt, givenUp))),
  );
  for (;;) {
    const files = await db
      .select({ id: assets.id, key: assets.storageKey, ready: assets.ready })
      .from(assets)
      .where(due)
      .limit(BATCH);
    if (files.length === 0) return removed;
    for (const file of files) {
      await storage.remove(file.key);
      const why = file.ready ? "expired" : "never_arrived";
      await db.update(assets).set({ goneSince: now, goneWhy: why }).where(eq(assets.id, file.id));
      removed[why] += 1;
    }
  }
}

export async function startJobs(boss: PgBoss, db: Database, storage: Storage): Promise<void> {
  await boss.work(CLEAN_UP, async () => {
    const removed = await cleanUp(db, storage);
    console.log(JSON.stringify({ level: "info", what: "clean-up", ...removed }));
  });
  await boss.schedule(CLEAN_UP, "7 * * * *");
}
