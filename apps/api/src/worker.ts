import { PgBoss } from "pg-boss";
import { check } from "./check.ts";
import { readWorkerConfig, settingsOrStop } from "./config.ts";
import { connect } from "./db/client.ts";
import { createHeartbeat, onCrash, tellErrors } from "./heartbeat.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";
import { onStop } from "./stop.ts";
import { createStorage } from "./storage.ts";

const config = settingsOrStop(readWorkerConfig);
const storage = createStorage(config);
const checked = check("storage", () => storage.check());
const { pool, db } = connect(config.DB_WORKER_URL, 3);
const boss = new PgBoss({
  connectionString: config.DB_WORKER_URL,
  max: 3,
  migrate: false,
  createSchema: false,
});
boss.on("error", (error) => log({ level: "error", what: "jobs", message: error.message }));

await boss.start();
const heartbeat = createHeartbeat(config);
onCrash(heartbeat, "worker");
await startJobs(boss, db, storage, heartbeat);
log({
  level: "info",
  what: "started",
  part: "worker",
  env: config.APP_ENV,
  commit: config.APP_COMMIT,
});
void checked.then(() => tellErrors(heartbeat, "worker"));

onStop(async () => {
  await boss.stop();
  await pool.end();
  await tellErrors(heartbeat, "worker");
});
