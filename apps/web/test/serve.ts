// The built web app and a real API, on a new and empty database. Playwright
// starts this. It needs `bun scripts/dev-services.ts`.
import { fileURLToPath } from "node:url";
import { devEnv } from "../../../scripts/dev-env.ts";
import { MAIL_FOLDER } from "./person.ts";

const DATABASE = "usetarsee_web_test";
const web = fileURLToPath(new URL("..", import.meta.url));
const api = fileURLToPath(new URL("../../api", import.meta.url));
const env = { ...process.env, ...devEnv(DATABASE, MAIL_FOLDER) };

const admin = new Bun.SQL(devEnv("postgres").DATABASE_ADMIN_URL);
await admin.unsafe(`drop database if exists ${DATABASE} with (force)`);
await admin.unsafe(`create database ${DATABASE}`);
await admin.close();

const output = { stdout: "inherit", stderr: "inherit" } as const;
const migration = Bun.spawnSync(["bun", "src/db/migrate.ts"], { cwd: api, env, ...output });
if (!migration.success) process.exit(1);

const running = [
  Bun.spawn(["bun", "src/server.ts"], { cwd: api, env, ...output }),
  Bun.spawn(["bun", "node_modules/.bin/vite", "preview"], { cwd: web, env, ...output }),
];
const stop = () => {
  for (const part of running) part.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await Promise.race(running.map((part) => part.exited));
stop();
