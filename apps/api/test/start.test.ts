import { afterEach, expect, spyOn, test } from "bun:test";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { devEnv } from "../../../scripts/dev-env.ts";
import { check } from "../src/check.ts";
import { createHeartbeat } from "../src/heartbeat.ts";
import { takeErrors } from "../src/log.ts";
import { checkMail } from "../src/mail.ts";
import { createStorage } from "../src/storage.ts";

const lines: { level: string; message: string }[] = [];
for (const method of ["log", "warn", "error"] as const) {
  spyOn(console, method).mockImplementation((line: string) => void lines.push(JSON.parse(line)));
}
afterEach(() => {
  lines.length = 0;
  takeErrors();
});
/** One try only. */
const checkNow = (service: string, ask: () => Promise<string>) => check(service, ask, -1);

const storageConfig = {
  S3_FILES_ENDPOINT: "",
  S3_FILES_BUCKET: "files",
  S3_FILES_REGION: "us-east-1",
  S3_FILES_ACCESS_KEY_ID: "id-secret",
  S3_FILES_SECRET_ACCESS_KEY: "key-secret",
};

const error = (code: string) => `<Error><Code>${code}</Code><Key>id-secret</Key></Error>`;

test("the log says whether the storage takes our key", async () => {
  let answer = new Response(null, { status: 204 });
  const asked: string[] = [];
  using server = Bun.serve({
    port: 0,
    fetch: (request) => {
      asked.push(`${request.method} ${new URL(request.url).pathname}`);
      return answer;
    },
  });
  const storage = createStorage({ ...storageConfig, S3_FILES_ENDPOINT: server.url.origin });
  for (const [status, body, level, message] of [
    [204, null, "info", "storage ok"],
    [404, error("NoSuchKey"), "info", "storage ok"],
    [404, error("NoSuchBucket"), "error", "storage refused: 404 NoSuchBucket"],
    [403, error("AccessDenied"), "error", "storage refused: 403 AccessDenied"],
    [400, "", "error", "storage refused: 400"],
    [408, "", "warn", "storage not reached: 408"],
  ] as const) {
    answer = new Response(body, { status });
    await checkNow("storage", () => storage.check());
    expect(lines.pop()).toMatchObject({ level, message });
  }
  expect(new Set(asked)).toEqual(new Set(["DELETE /files/start-check"]));
});

test("the real storage takes the check, and refuses a wrong key", async () => {
  const config = devEnv();
  await checkNow("storage", () => createStorage(config).check());
  const wrong = createStorage({ ...config, S3_FILES_SECRET_ACCESS_KEY: "wrong-secret" });
  await checkNow("storage", () => wrong.check());
  expect(lines.map(({ message }) => message)).toEqual([
    "storage ok",
    "storage refused: 403 SignatureDoesNotMatch",
  ]);
});

/** A mail server that gives this answer to a password. */
async function mailServer(login: string) {
  const heard: string[] = [];
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.write("220 hi\r\n");
    socket.on("data", (data) => {
      const said = data.toString();
      heard.push(said.split(/\s/)[0]!);
      if (said.startsWith("EHLO")) socket.write("250-hi\r\n250 AUTH PLAIN\r\n");
      else if (said.startsWith("AUTH")) socket.write(`${login} me@example.test\r\n`);
      else socket.write("250 ok\r\n");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  return { heard, port, [Symbol.dispose]: () => void server.close() };
}

test("the log says whether the mail server takes our login, and no mail goes out", async () => {
  for (const [answer, level, message] of [
    ["235 ok", "info", "mail ok"],
    ["535 5.7.8 no", "error", "mail refused: 535"],
    ["454 later", "warn", "mail not reached: EAUTH"],
  ] as const) {
    using server = await mailServer(answer);
    const url = `smtp://me:mail-secret@127.0.0.1:${server.port}`;
    await checkNow("mail", () => checkMail({ MAIL_SMTP_URL: url }));
    expect(lines.pop()).toMatchObject({ level, message });
    expect(server.heard).not.toContain("MAIL");
  }
  await checkNow("mail", () => checkMail({ MAIL_SMTP_URL: "smtp://me:mail-secret@127.0.0.1:1" }));
  expect(lines.pop()).toMatchObject({ level: "warn", message: "mail not reached: ESOCKET" });
});

test("the log says whether the alert service takes our key", async () => {
  let status = 200;
  const fetched = spyOn(globalThis, "fetch").mockImplementation(
    (async () => new Response("", { status })) as unknown as typeof fetch,
  );
  const heartbeat = createHeartbeat({
    APP_ENV: "staging",
    HEALTHCHECKS_PING_URL: "https://alerts.test/ping-secret",
  });
  for (status of [200, 200, 404, 503]) await heartbeat("api");
  createHeartbeat({ APP_ENV: "staging" });
  createHeartbeat({ APP_ENV: "development" });
  fetched.mockRestore();
  expect(lines.map(({ message }) => message)).toEqual([
    "alerts ok",
    "alerts refused: 404",
    "alerts not reached: 503",
    "alerts are off: HEALTHCHECKS_PING_URL is missing",
  ]);
});

/** Starts one part that must refuse, and gives the one line that it wrote. */
const start = async (file: string, env: Record<string, string>) => {
  const run = Bun.spawn(["bun", fileURLToPath(new URL(`../src/${file}`, import.meta.url))], {
    env: { PATH: process.env["PATH"], ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const said = (await new Response(run.stdout).text()) + (await new Response(run.stderr).text());
  expect(await run.exited).toBe(1);
  expect(said).not.toContain("secret");
  expect(said.trim().split("\n")).toHaveLength(1);
  return JSON.parse(said) as { what: string; problems: string[] };
};

test("one line names every wrong setting, and no value", async () => {
  const { MAIL_FOLDER: _, AUTH_SECRET: __, ...env } = devEnv();
  const api = await start("server.ts", {
    ...env,
    APP_ENV: "staging",
    APP_PUBLIC_URL: "http://secret.example",
    // Without its first part, so that it is no address at all.
    DB_APP_URL: "bugmata_app:secret@host/database",
    MAIL_SMTP_URL: "me:secret@mail.example",
    S3_FILES_ENDPOINT: "",
  });
  expect(api.what).toBe("settings");
  const named = api.problems.map((problem) => problem.split(/[ :]/)[0]);
  expect(new Set(named)).toEqual(
    new Set([
      "S3_FILES_ENDPOINT",
      "APP_PUBLIC_URL",
      "DB_APP_URL",
      "AUTH_SECRET",
      "MAIL_SMTP_URL",
      "AUTH_TRUSTED_IP_HEADER",
    ]),
  );
  expect(api.problems).toContain("AUTH_SECRET is missing");

  // The migration runs first in the same container, and names what the worker lacks too.
  const worker = await start("db/migrate.ts", { APP_ENV: "staging" });
  expect(worker.problems).toContain("DB_ADMIN_URL is missing");
  expect(worker.problems).toContain("S3_FILES_BUCKET is missing");
});
