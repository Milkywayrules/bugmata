import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { check } from "./check.ts";
import { readApiConfig, settingsOrStop } from "./config.ts";
import { assertLimitedRole, assertMigrated, connect } from "./db/client.ts";
import { createHeartbeat, onCrash, tellErrors } from "./heartbeat.ts";
import { log } from "./log.ts";
import { checkMail, createMailer } from "./mail.ts";
import { retry } from "./retry.ts";
import { onStop } from "./stop.ts";
import { createStorage } from "./storage.ts";

// The only file that needs Bun's own server.
const config = settingsOrStop(readApiConfig);
const storage = createStorage(config);
// Before the wait for the database, so that a wrong key shows up right away.
const checked = Promise.all([
  check("mail", () => checkMail(config)),
  check("storage", () => storage.check()),
]);
const { pool, db } = connect(config.DB_APP_URL);
// The worker brings the database up to date. In a deployment, both start together.
await retry(() => assertMigrated(db), 5);
await assertLimitedRole(db);
const sendMail = createMailer(config);
const auth = createAuth(config, db, sendMail);
const app = createApp({ config, db, auth, sendMail, storage });

const server = Bun.serve({ port: config.PORT, fetch: app.fetch, idleTimeout: 30 });
log({
  level: "info",
  what: "started",
  part: "api",
  port: server.port,
  env: config.APP_ENV,
  commit: config.APP_COMMIT,
});

const heartbeat = createHeartbeat(config);
onCrash(heartbeat, "api");
setInterval(() => void tellErrors(heartbeat, "api"), 5 * 60_000).unref();
// After the checks, so that the first sign already names a refused key.
void checked.then(() => tellErrors(heartbeat, "api"));

onStop(async () => {
  await server.stop();
  await pool.end();
  await tellErrors(heartbeat, "api");
});
