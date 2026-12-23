import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { readApiConfig } from "./config.ts";
import { assertLimitedRole, assertMigrated, connect } from "./db/client.ts";
import { createHeartbeat } from "./heartbeat.ts";
import { log, takeErrors } from "./log.ts";
import { createMailer } from "./mail.ts";
import { retry } from "./retry.ts";
import { onStop } from "./stop.ts";
import { createStorage } from "./storage.ts";

// The only file that needs Bun's own server.
const config = readApiConfig();
const { pool, db } = connect(config.DATABASE_URL);
// The worker brings the database up to date. In a deployment, both start together.
await retry(() => assertMigrated(db), 5);
await assertLimitedRole(db);
const sendMail = createMailer(config);
const auth = createAuth(config, db, sendMail);
const app = createApp({ config, db, auth, sendMail, storage: createStorage(config) });

const server = Bun.serve({ port: config.PORT, fetch: app.fetch, idleTimeout: 30 });
log({ level: "info", what: "started", part: "api", port: server.port, env: config.APP_ENV });

const heartbeat = createHeartbeat(config);
setInterval(() => void heartbeat("api", takeErrors()), 5 * 60_000).unref();
void heartbeat("api");

onStop(async () => {
  await server.stop();
  await pool.end();
});
