import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { readApiConfig } from "./config.ts";
import { assertLimitedRole, connect } from "./db/client.ts";
import { createMailer } from "./mail.ts";
import { onStop } from "./stop.ts";
import { createStorage } from "./storage.ts";

// The only file that needs Bun's own server.
const config = readApiConfig();
const { pool, db } = connect(config.DATABASE_URL);
await assertLimitedRole(db);
const sendMail = createMailer(config);
const auth = createAuth(config, db, sendMail);
const app = createApp({ config, db, auth, sendMail, storage: createStorage(config) });

const server = Bun.serve({ port: config.PORT, fetch: app.fetch, idleTimeout: 30 });
console.log(
  JSON.stringify({
    level: "info",
    what: "started",
    part: "api",
    port: server.port,
    env: config.APP_ENV,
  }),
);

onStop(async () => {
  await server.stop();
  await pool.end();
});
