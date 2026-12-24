// The built web app and a real API on one address, with a new and empty
// database. The loop test starts this. It needs `bun scripts/dev-services.ts`
// and `bun run build` in the root folder first.
import { fileURLToPath } from "node:url";
import { devEnv } from "../../../scripts/dev-env.ts";
import { securityHeaders } from "../../web/security-headers.ts";

const DATABASE = "usetarsee_loop_test";
const port = Number(process.env["LOOP_PORT"]);
const mail = process.env["LOOP_MAIL"]!;
const folder = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const api = folder("api");
const env = {
  ...process.env,
  ...devEnv(DATABASE, mail),
  PORT: String(port + 1),
  PUBLIC_URL: `http://localhost:${port}`,
};

const headers = securityHeaders(new URL(env.S3_ENDPOINT).origin);
// First, because nothing else may start when the port is taken.
Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      const answer = await fetch(`http://127.0.0.1:${port + 1}${pathname}${search}`, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: "manual",
      });
      // The body is already unpacked, so these no longer describe it.
      const answerHeaders = new Headers(answer.headers);
      answerHeaders.delete("content-encoding");
      answerHeaders.delete("content-length");
      return new Response(answer.body, { status: answer.status, headers: answerHeaders });
    }
    // The address is already without "..", and this server listens on this machine only.
    const file = Bun.file(`${folder("web/dist")}${pathname}`);
    const found = pathname !== "/" && (await file.exists());
    return new Response(found ? file : Bun.file(`${folder("web/dist")}/index.html`), { headers });
  },
});

let running: Bun.Subprocess | undefined;
// The test holds our input open, so this also ends when the test is killed.
void Bun.stdin.text().then(() => {
  running?.kill("SIGKILL");
  process.exit();
});

const healthy = () =>
  fetch(`http://127.0.0.1:${port + 1}/api/health`).then(
    (answer) => answer.ok,
    () => false,
  );
if (await healthy()) throw new Error(`Port ${port + 1} is in use`);

const admin = new Bun.SQL(devEnv("postgres").DATABASE_ADMIN_URL);
await admin.unsafe(`drop database if exists ${DATABASE} with (force)`);
await admin.unsafe(`create database ${DATABASE}`);
await admin.close();

// Our own output only says when the product is ready.
const output = { stdout: "ignore", stderr: "inherit" } as const;
const migration = Bun.spawnSync(["bun", "src/db/migrate.ts"], { cwd: api, env, ...output });
if (!migration.success) process.exit(1);
running = Bun.spawn(["bun", "src/server.ts"], { cwd: api, env, ...output });
void running.exited.then(() => process.exit(1));

while (!(await healthy())) await Bun.sleep(100);
console.log("ready");
