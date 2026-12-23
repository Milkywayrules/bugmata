import { afterAll, expect, spyOn, test } from "bun:test";
import { createServer } from "node:net";
import { createHeartbeat, tellErrors } from "../src/heartbeat.ts";
import { log, takeErrors } from "../src/log.ts";
import { createMailer, isRefusedAddress } from "../src/mail.ts";
import { removeOlder } from "../src/ops/backup.ts";
import { runTool } from "../src/ops/postgres.ts";

const quiet = [spyOn(console, "error"), spyOn(console, "warn")];
for (const spy of quiet) spy.mockImplementation(() => {});
const fetched = spyOn(globalThis, "fetch");
afterAll(() => {
  for (const spy of [...quiet, fetched]) spy.mockRestore();
});

test("an error that nobody heard of is told again", async () => {
  takeErrors();
  const heartbeat = createHeartbeat({
    APP_ENV: "staging",
    HEARTBEAT_URL: "https://alerts.test/key",
  });
  log({ level: "error", what: "crash" });

  fetched.mockRejectedValueOnce(new Error("offline"));
  await tellErrors(heartbeat, "api");
  fetched.mockResolvedValue(new Response("OK"));
  await tellErrors(heartbeat, "api");
  await tellErrors(heartbeat, "api");

  const sent = fetched.mock.calls.map(([url, init]) => [String(url), init?.body]);
  expect(sent).toEqual([
    ["https://alerts.test/key/staging-api/fail?create=1", "crash 1"],
    ["https://alerts.test/key/staging-api/fail?create=1", "crash 1"],
    ["https://alerts.test/key/staging-api?create=1", ""],
  ]);
});

/** A mail server that says no at one step. */
async function refusedAt(step: string): Promise<string> {
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.write("220 hi\r\n");
    socket.on("data", (data) => {
      const no = data.toString().startsWith(step);
      socket.write(no ? "550 5.7.1 qa@example.test no\r\n" : "250 ok\r\n");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  const send = createMailer({ MAIL_FROM: "a@example.test", SMTP_URL: `smtp://127.0.0.1:${port}` });
  const error = await send({ to: "qa@example.test", subject: "", text: "" }).catch((e: Error) => e);
  server.close();
  return (error as Error).message;
}

test("only a refused address is no reason to call us", async () => {
  const address = await refusedAt("RCPT TO");
  const sender = await refusedAt("MAIL FROM");
  expect([address, isRefusedAddress(address)]).toEqual([
    "The mail server refused this address: 550",
    true,
  ]);
  expect([sender, isRefusedAddress(sender)]).toEqual(["The mail server refused: 550", false]);
});

const file = (key: string, day: number) => ({
  key,
  lastModified: new Date(Date.UTC(2026, 0, day)).toISOString(),
});

test("old backups go, page after page", async () => {
  const files = [file("weekly/1", 1), file("weekly/2", 2), file("weekly/3", 3)];
  const removed: string[] = [];
  const store = {
    list: async ({ startAfter = "" }) => {
      const rest = files.filter(({ key }) => key > startAfter);
      return { contents: rest.slice(0, 1), isTruncated: rest.length > 1 };
    },
    delete: async (key: string) => void removed.push(key),
  };
  await removeOlder(store as never, "weekly/", new Date(Date.UTC(2026, 0, 3)));
  expect(removed).toEqual(["weekly/1", "weekly/2"]);
});

test("a tool that fails says which one", async () => {
  await expect(runTool(["false"])).rejects.toThrow("false failed");
});
