// Builds the images and runs a whole staging setup on this machine:
//   bun deploy/test/run.ts          everything, then clean up
//   bun deploy/test/run.ts --keep   leaves it running, to look around
import { strict as assert } from "node:assert";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { $ } from "bun";

const root = fileURLToPath(new URL("../..", import.meta.url));
$.cwd(root);
const keep = process.argv.includes("--keep");

const secret = process.env["NODE_EXTRA_CA_CERTS"];
const forBuild = secret ? ["--network", "host", "--secret", `id=ca,src=${secret}`] : [];
const commit = process.env["APP_COMMIT"] || "unknown";
for (const target of ["worker", "api", "web", "ops"]) {
  console.log(`Building ${target}`);
  await $`docker build --quiet ${forBuild} --build-arg APP_COMMIT=${commit} --file deploy/Dockerfile --target ${target} --tag bugmata-${target}:test .`.quiet();
}

const certs = await mkdtemp(`${tmpdir()}/bugmata-certs-`);
await chmod(certs, 0o755);
const openssl = (...args: string[]) => $`openssl ${args}`.cwd(certs).quiet();
const newKey = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes"];
await openssl(
  "req",
  "-x509",
  ...newKey,
  "-subj",
  "/CN=test-ca",
  "-keyout",
  "ca.key",
  "-out",
  "ca.pem",
);
await openssl(
  "req",
  ...newKey,
  "-subj",
  "/CN=staging.test",
  "-keyout",
  "server.key",
  "-out",
  "server.csr",
);
await Bun.write(`${certs}/names`, "subjectAltName=DNS:*.staging.test\n");
const signed = ["-CA", "ca.pem", "-CAkey", "ca.key", "-extfile", "names", "-out", "server.pem"];
await openssl("x509", "-req", "-in", "server.csr", ...signed);
// The stand-ins read it as other users.
await chmod(`${certs}/server.key`, 0o644);

const BACKUP_ENCRYPTION_KEY = (await $`docker run --rm bugmata-ops:test backup-key`.text()).trim();
const env = { ...process.env, CERTS: certs, BACKUP_ENCRYPTION_KEY, APP_COMMIT: commit };
const compose = (...args: string[]) =>
  $`docker compose --file deploy/test/compose.yml ${args}`.env(env);
const sql = (database: string, query: string) =>
  compose("exec", "-T", "postgres", "psql", "-U", "postgres", "-d", database, "-Atc", query).text();
const step = (what: string) => console.log(`  ok  ${what}`);

let failed = true;
try {
  console.log("Starting staging");
  await compose("up", "--detach", "--quiet-pull", "files").quiet();
  await compose(
    "exec",
    "-T",
    "files",
    "mkdir",
    "-p",
    "/data/files",
    "/data/backups",
    "/data/copies",
  ).quiet();
  await compose("up", "--detach", "--quiet-pull").quiet();

  const seen = await compose("run", "--rm", "-T", "check").text();
  console.log(seen.trimEnd());
  const reportId = /report (\S+)$/.exec(seen.trim())![1]!;

  for (const [part, services] of [
    ["api", ["mail", "storage", "alerts"]],
    ["worker", ["storage", "alerts"]],
  ] as const) {
    const lines = await compose("logs", "--no-log-prefix", part).text();
    assert.ok(lines.includes(`"part":"${part}"`) && lines.includes(`"commit":"${commit}"`));
    for (const service of services) assert.match(lines, new RegExp(`"message":"${service} ok`));
  }
  step("the log says that every key works, and which commit runs");

  const inWorker = await compose("exec", "-T", "worker", "sh", "-c", "cat /proc/1/environ").text();
  assert.ok(!inWorker.includes("owner@") && inWorker.includes("bugmata_worker"));
  step("the worker forgets the password of the owner once the database is up to date");

  // The day after a disaster: a new database, the newest backup, the migration.
  // The first backup may be older than the report, so make one more.
  await compose("exec", "-T", "ops", "bun", "src/ops/main.ts", "backup").quiet();
  const files = await compose("exec", "-T", "files", "ls", "/data/backups/hourly").text();
  const file = files.trim().split("\n").toSorted().at(-1);
  await sql("postgres", "create database restored");
  const restored = "DB_ADMIN_URL=postgres://postgres:owner@postgres:5432/restored";
  const restore = () =>
    compose(
      "exec",
      "-T",
      "-e",
      restored,
      "ops",
      "bun",
      "src/ops/main.ts",
      "restore",
      `hourly/${file}`,
    );
  await restore().quiet();
  await compose("run", "--rm", "-T", "migrate-restored").quiet();
  assert.equal((await sql("restored", "select id from reports")).trim(), reportId);
  assert.equal((await sql("bugmata", "select count(*) from sessions")).trim(), "1");
  assert.equal((await sql("restored", "select count(*) from sessions")).trim(), "0");
  const asApp = await sql("restored", "set role bugmata_app; select count(*) from reports");
  assert.equal(asApp.trim().split("\n").at(-1), "0");
  const again = await restore().nothrow().quiet();
  assert.notEqual(again.exitCode, 0);
  step("a backup restores into a new database, with its row security, and never into a used one");

  await compose("stop", "--timeout", "1", "files").quiet();
  await compose("restart", "ops").quiet();
  const alerts = () => compose("exec", "-T", "alerts", "wget", "-qO-", "localhost:8000").text();
  for (let i = 0; !(await alerts()).includes("/key/staging-backup/fail"); i++) {
    if (i > 60) throw new Error("Nobody heard that the backup failed");
    await Bun.sleep(1000);
  }
  step("a backup that fails raises an alert");

  await compose("stop", "--timeout", "25", "web", "api", "worker", "ops").quiet();
  const states = await compose(
    "ps",
    "--all",
    "--format",
    "{{.Service}} {{.ExitCode}}",
    "web",
    "api",
    "worker",
    "ops",
  ).text();
  assert.deepEqual(states.trim().split("\n").toSorted(), ["api 0", "ops 0", "web 0", "worker 0"]);
  step("every part finishes its work when it is asked to stop");
  failed = false;
  console.log("deploy test: passed");
} catch (error) {
  const { stderr, message } = error as Error & { stderr?: Buffer };
  console.error(message, stderr?.toString() ?? "");
  console.error(await compose("logs", "--tail", "40").nothrow().text());
} finally {
  if (!keep) {
    await compose("--profile", "by-hand", "down", "--volumes", "--timeout", "1").nothrow().quiet();
    await rm(certs, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
