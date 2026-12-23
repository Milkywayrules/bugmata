import { PgBoss } from "pg-boss";
import { readWorkerConfig } from "./config.ts";
import { connect } from "./db/client.ts";
import { startJobs } from "./jobs.ts";
import { onStop } from "./stop.ts";
import { createStorage } from "./storage.ts";

const config = readWorkerConfig();
const { pool, db } = connect(config.DATABASE_WORKER_URL, 3);
const boss = new PgBoss({
  connectionString: config.DATABASE_WORKER_URL,
  max: 3,
  migrate: false,
  createSchema: false,
});
boss.on("error", (error) =>
  console.error(JSON.stringify({ level: "error", what: "jobs", message: error.message })),
);

await boss.start();
await startJobs(boss, db, createStorage(config));
console.log(
  JSON.stringify({ level: "info", what: "started", part: "worker", env: config.APP_ENV }),
);

onStop(async () => {
  await boss.stop();
  await pool.end();
});
