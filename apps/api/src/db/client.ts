import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import journal from "../../migrations/meta/_journal.json" with { type: "json" };
import { log } from "../log.ts";
import * as schema from "./schema.ts";

export function connect(url: string, max = 10) {
  const pool = new Pool({
    connectionString: url,
    max,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 15_000,
  });
  // Without a listener, a dropped idle connection would stop the process.
  pool.on("error", (error) => log({ level: "error", what: "database", message: error.message }));
  return { pool, db: drizzle(pool, { schema }) };
}

export type Database = ReturnType<typeof connect>["db"];
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Runs queries as one person. Row security hides everything they may not see. */
export function asPerson<T>(
  db: Database,
  who: { userId: string; projectId?: string },
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.user_id', ${who.userId}, true), set_config('app.project_id', ${who.projectId ?? ""}, true)`,
    );
    return work(tx);
  });
}

/** Holds back other changes to who is in this workspace. Read the memberships after it. */
export const lockWorkspace = (tx: Transaction, workspaceId: string) =>
  tx.execute(sql`select app.lock_workspace(${workspaceId})`);

/** Fails while the database is older than this code. A newer one is fine. */
export async function assertMigrated(db: Database): Promise<void> {
  const newest = Math.max(...journal.entries.map(({ when }) => when));
  const { rows } = await db.execute<{ last: string | null }>(
    sql`select max(created_at) as last from drizzle.__drizzle_migrations`,
  );
  if (Number(rows[0]?.last ?? 0) < newest) throw new Error("The database is not up to date yet.");
}

/** Row security does not apply to superusers and owners, so refuse to run as one. */
export async function assertLimitedRole(db: Database): Promise<void> {
  const { rows } = await db.execute<{ unlimited: boolean }>(sql`
    select rolsuper or rolbypassrls
      or exists (select 1 from pg_class where relname = 'reports' and pg_has_role(relowner, 'member')) as unlimited
    from pg_roles where rolname = current_user`);
  if (rows[0]?.unlimited !== false) {
    throw new Error(
      "The database role ignores row security. Use the role that the migration creates.",
    );
  }
}
