import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as runMigrations } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { PgBoss } from "pg-boss";
import { reasonOf } from "../check.ts";
import {
  type MigrateConfig,
  readMigrateConfig,
  readWorkerConfig,
  settingsOrStop,
} from "../config.ts";
import { createQueues } from "../jobs.ts";
import { log } from "../log.ts";
import { retry } from "../retry.ts";

const LOCK = 7_207_831;

async function ensureRole(client: Client, url: string, seesAll = false) {
  const { username, password } = new URL(url);
  const name = client.escapeIdentifier(username);
  const secret = client.escapeLiteral(decodeURIComponent(password));
  const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [username]);
  await client.query(
    `${rowCount ? "alter" : "create"} role ${name} with login nosuperuser ${seesAll ? "bypassrls" : "nobypassrls"} nocreatedb nocreaterole password ${secret}`,
  );
}

/** Brings the database up to date. Run it before the API and the worker start. */
export async function migrate(config: MigrateConfig): Promise<void> {
  const client = new Client({ connectionString: config.DB_ADMIN_URL });
  await client.connect();
  try {
    // Two deployments at once wait for each other.
    await client.query("select pg_advisory_lock($1)", [LOCK]);
    await ensureRole(client, config.DB_APP_URL);
    await ensureRole(client, config.DB_WORKER_URL);
    if (config.DB_BACKUP_URL) {
      // It reads everything and can change nothing.
      await ensureRole(client, config.DB_BACKUP_URL, true);
      await client.query("grant pg_read_all_data to bugmata_backup");
    }
    await runMigrations(drizzle(client), {
      migrationsFolder: fileURLToPath(new URL("../../migrations", import.meta.url)),
    });

    const boss = new PgBoss({
      connectionString: config.DB_ADMIN_URL,
      max: 2,
      schedule: false,
      supervise: false,
    });
    boss.on("error", (error) => console.error(error.message));
    await boss.start();
    await createQueues(boss);
    await boss.stop({ graceful: false });
    await client.query(`
      grant usage on schema drizzle to bugmata_app;
      grant select on drizzle.__drizzle_migrations to bugmata_app;
      grant usage on schema pgboss to bugmata_worker;
      grant select, insert, update, delete on all tables in schema pgboss to bugmata_worker;
      grant usage, select on all sequences in schema pgboss to bugmata_worker;
      grant execute on all functions in schema pgboss to bugmata_worker;`);
  } finally {
    await client.end();
  }
}

/** The database may still be starting. */
async function canConnect(connectionString: string) {
  const client = new Client({ connectionString });
  await client.connect();
  await client.end();
}

if (import.meta.main) {
  // The worker starts right after this, so name what is wrong for both at once.
  const config = settingsOrStop(readMigrateConfig, readWorkerConfig);
  await retry(() => canConnect(config.DB_ADMIN_URL), 1).catch((error) => {
    // Its own words name the administrator, so only the reason goes into the log.
    log({ level: "error", what: "database", message: `database refused: ${reasonOf(error)}` });
    process.exit(1);
  });
  await migrate(config);
  console.log("The database is up to date.");
}
