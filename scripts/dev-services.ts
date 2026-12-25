// Starts PostgreSQL and file storage in Docker, and makes the bucket.
import { fileURLToPath } from "node:url";
import { devEnv } from "./dev-env.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

function compose(...args: string[]): void {
  const run = Bun.spawnSync(["docker", "compose", "-f", "compose.dev.yml", ...args], {
    cwd: root,
    stdout: "ignore",
    stderr: "pipe",
  });
  if (!run.success) throw new Error(`Docker failed. Is it running?\n${run.stderr.toString()}`);
}

export function startServices(): void {
  compose("up", "--detach", "--wait", "--quiet-pull");
  // This storage server keeps each bucket as a folder.
  compose("exec", "-T", "storage", "mkdir", "-p", `/data/${devEnv().S3_FILES_BUCKET}`);
}

if (import.meta.main) {
  startServices();
  console.log("PostgreSQL and storage are running.");
}
