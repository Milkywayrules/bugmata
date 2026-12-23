import { and, asc, eq, gt, isNull, lt, or } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import type { Database } from "./db/client.ts";
import {
  accessTokens,
  assets,
  connectionCodes,
  counters,
  invitations,
  reports,
  sessions,
  verifications,
} from "./db/schema.ts";
import type { Heartbeat } from "./heartbeat.ts";
import { log, takeErrors } from "./log.ts";
import { UPLOAD_GRACE } from "./reports/store.ts";
import type { Storage } from "./storage.ts";

const CLEAN_UP = "clean-up";
const BATCH = 100;
// So many in a row means that storage is down, and the rest would fail as well.
const GIVE_UP_AFTER = 25;
const DAY = 24 * 60 * 60 * 1000;
// An upload may start for 15 minutes, and a large video takes a while.
const UPLOAD_SETTLES = 60 * 60 * 1000;
// Longer than the longest limit in limits.ts.
const KEEP_COUNTERS = 2 * DAY;
const KEEP_DEAD_TOKENS = 30 * DAY;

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

/** Drizzle puts the values of a query into its message, so take the cause. */
const messageOf = (error: unknown) => {
  const { cause = error } = error as Error;
  return cause instanceof Error ? cause.message : String(cause);
};

/** Goes through the rows once. A row that fails waits for the next run and stops no other. */
async function forEach<T extends { id: string }>(
  rowsAfter: (id: string) => Promise<T[]>,
  remove: (row: T) => Promise<void>,
  failures: string[],
) {
  let inARow = 0;
  for (let last = ""; ;) {
    const rows = await rowsAfter(last);
    for (const row of rows) {
      try {
        await remove(row);
        inARow = 0;
      } catch (error) {
        failures.push(messageOf(error));
        inARow += 1;
        if (inARow === GIVE_UP_AFTER) return;
      }
    }
    if (rows.length < BATCH) return;
    last = rows.at(-1)!.id;
  }
}

const whyGone = (file: { ready: boolean }) => (file.ready ? "expired" : "never_arrived");

/**
 * Deletes expired files, and gives up on uploads that never arrived. The rows
 * stay, so that the report can say what is gone and since when. The file goes
 * first: when something fails halfway, the next run tries again.
 */
async function removeFiles(db: Database, storage: Storage, now: Date, failures: string[]) {
  const removed = { expired: 0, never_arrived: 0 };
  const givenUp = new Date(now.getTime() - UPLOAD_GRACE);
  const due = and(
    isNull(assets.goneSince),
    or(lt(assets.expiresAt, now), and(eq(assets.ready, false), lt(assets.createdAt, givenUp))),
  );
  await forEach(
    (after) =>
      db
        .select({ id: assets.id, key: assets.storageKey, ready: assets.ready })
        .from(assets)
        .where(and(due, gt(assets.id, after)))
        .orderBy(asc(assets.id))
        .limit(BATCH),
    async (file) => {
      await storage.remove(file.key);
      await db
        .update(assets)
        .set({ goneSince: now, goneWhy: whyGone(file) })
        .where(eq(assets.id, file.id));
      removed[whyGone(file)] += 1;
    },
    failures,
  );
  return removed;
}

/** Erases reports that a person deleted. Nobody has seen them since that moment. */
async function removeReports(db: Database, storage: Storage, now: Date, failures: string[]) {
  // An upload that was allowed before may still be on its way. Wait for it, or
  // its file would stay forever.
  const settled = new Date(now.getTime() - UPLOAD_SETTLES);
  let removed = 0;
  await forEach(
    (after) =>
      db
        .select({ id: reports.id })
        .from(reports)
        .where(and(lt(reports.deletedAt, settled), gt(reports.id, after)))
        .orderBy(asc(reports.id))
        .limit(BATCH),
    async ({ id }) => {
      const files = await db
        .select({ key: assets.storageKey })
        .from(assets)
        .where(eq(assets.reportId, id));
      for (const file of files) await storage.remove(file.key);
      await db.delete(reports).where(eq(reports.id, id));
      removed += 1;
    },
    failures,
  );
  return removed;
}

/** Removes what no longer works, because it still says who was here and when. */
async function removeLeftovers(db: Database, now: Date) {
  const deadTokens = new Date(now.getTime() - KEEP_DEAD_TOKENS);
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(verifications).where(lt(verifications.expiresAt, now));
  await db.delete(invitations).where(lt(invitations.expiresAt, now));
  await db.delete(connectionCodes).where(lt(connectionCodes.expiresAt, now));
  await db
    .delete(accessTokens)
    .where(or(lt(accessTokens.expiresAt, deadTokens), lt(accessTokens.revokedAt, deadTokens)));
  await db.delete(counters).where(lt(counters.startedAt, new Date(now.getTime() - KEEP_COUNTERS)));
}

export async function cleanUp(db: Database, storage: Storage, now = new Date()) {
  await removeLeftovers(db, now);
  const failures: string[] = [];
  const deleted = await removeReports(db, storage, now, failures);
  const removed = { ...(await removeFiles(db, storage, now, failures)), deleted };
  if (failures.length > 0) {
    throw new Error(`${failures.length} could not be removed, the first because: ${failures[0]}`);
  }
  return removed;
}

export async function startJobs(
  boss: PgBoss,
  db: Database,
  storage: Storage,
  heartbeat: Heartbeat,
): Promise<void> {
  await boss.work(CLEAN_UP, async () => {
    try {
      const removed = await cleanUp(db, storage);
      log({ level: "info", what: "clean-up", ...removed });
    } catch (error) {
      // The queue keeps the error to itself, and only tries again.
      const message = messageOf(error);
      log({ level: "error", what: "clean-up", message });
      throw error;
    } finally {
      await heartbeat("worker", takeErrors());
    }
  });
  await boss.schedule(CLEAN_UP, "7 * * * *");
}
