// Runs everything on this machine: `bun run dev`. Stop it with Ctrl+C.
//   bun run dev api worker   only these parts
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { devEnv, PORTS } from "./dev-env.ts";
import { startServices } from "./dev-services.ts";

const folder = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const parts = {
  api: { cwd: folder("apps/api"), command: ["bun", "--watch", "src/server.ts"] },
  worker: { cwd: folder("apps/api"), command: ["bun", "--watch", "src/worker.ts"] },
  web: { cwd: folder("apps/web"), command: ["bun", "run", "dev"] },
};
type Part = keyof typeof parts;

const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !(name in parts));
if (unknown.length > 0) {
  console.error(
    `Unknown part: ${unknown.join(", ")}. Choose from ${Object.keys(parts).join(", ")}.`,
  );
  process.exit(2);
}
const ready = (Object.keys(parts) as Part[]).filter((name) => existsSync(parts[name].cwd));
const chosen = asked.length > 0 ? (asked as Part[]) : ready;

const env = { ...process.env, ...devEnv("usetarsee", folder(".dev/mail")) };
startServices();
const migration = Bun.spawnSync(["bun", "src/db/migrate.ts"], {
  cwd: parts.api.cwd,
  env,
  stdout: "inherit",
  stderr: "inherit",
});
if (!migration.success) process.exit(1);

const running = chosen.map((name) =>
  Bun.spawn(parts[name].command, {
    cwd: parts[name].cwd,
    env,
    stdout: "inherit",
    stderr: "inherit",
  }),
);
console.log(`
  Web app        http://localhost:${PORTS.web}
  API            http://localhost:${PORTS.api}/api/v1/meta
  Sign-in codes  .dev/mail/<email>.json
`);

const stop = () => {
  for (const part of running) part.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// When one part fails to start, a half-running app would only confuse.
await Promise.race(running.map((part) => part.exited));
stop();
await Promise.all(running.map((part) => part.exited));
