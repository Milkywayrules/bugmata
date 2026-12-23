import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as runMigrations } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { PgBoss } from "pg-boss";
import { type MigrateConfig, readMigrateConfig } from "../config.ts";
import { createQueues } from "../jobs.ts";

const LOCK = 7_207_831;

async function ensureRole(client: Client, url: string) {
  const { username, password } = new URL(url);
  const name = client.escapeIdentifier(username);
  const secret = client.escapeLiteral(decodeURIComponent(password));
  const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [username]);
  await client.query(
    `${rowCount ? "alter" : "create"} role ${name} with login nosuperuser nobypassrls nocreatedb nocreaterole password ${secret}`,
  );
}

/** Brings the database up to date. Run it before the API and the worker start. */
export async function migrate(config: MigrateConfig): Promise<void> {
  const client = new Client({ connectionString: config.DATABASE_ADMIN_URL });
  await client.connect();
  try {
    // Two deployments at once wait for each other.
    await client.query("select pg_advisory_lock($1)", [LOCK]);
    await ensureRole(client, config.DATABASE_URL);
    await ensureRole(client, config.DATABASE_WORKER_URL);
    await runMigrations(drizzle(client), {
      migrationsFolder: fileURLToPath(new URL("../../migrations", import.meta.url)),
    });

    const boss = new PgBoss({
      connectionString: config.DATABASE_ADMIN_URL,
      max: 2,
      schedule: false,
      supervise: false,
    });
    boss.on("error", (error) => console.error(error.message));
    await boss.start();
    await createQueues(boss);
    await boss.stop({ graceful: false });
    await client.query(`
      grant usage on schema pgboss to usetarsee_worker;
      grant select, insert, update, delete on all tables in schema pgboss to usetarsee_worker;
      grant usage, select on all sequences in schema pgboss to usetarsee_worker;
      grant execute on all functions in schema pgboss to usetarsee_worker;`);
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  await migrate(readMigrateConfig());
  console.log("The database is up to date.");
}
