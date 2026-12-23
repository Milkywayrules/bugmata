import { expect, test } from "bun:test";
import { PgBoss } from "pg-boss";
import * as api from "@usetarsee/contract/client";
import { cleanUp } from "../src/jobs.ts";
import { failureOf, fileOf, newReport, startApi } from "./setup.ts";

const server = await startApi();
const qa = await server.signIn("qa@example.test");
const DAY = 24 * 60 * 60 * 1000;
const image = [{ kind: "screenshot", media_type: "image/png", bytes: 8, taken_ms: 1 }];
const keyOf = async (id: string) =>
  (await server.asOwner("select storage_key from assets where id = $1", [id]))[0]
    .storage_key as string;

test("an expired file goes, and the report stays and says so", async () => {
  const { report, uploads } = await newReport(qa.client, qa.project.id, { assets: image });
  const upload = uploads[0]!;
  await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: fileOf("image/png", 8),
  });
  await api.completeAsset(upload.asset_id, { client: qa.client });
  const key = await keyOf(upload.asset_id);
  expect((await server.storage.inspect(key))?.bytes).toBe(8);
  expect(await cleanUp(server.worker, server.storage)).toEqual({ expired: 0, never_arrived: 0 });

  const later = new Date(Date.now() + 31 * DAY);
  expect((await cleanUp(server.worker, server.storage, later)).expired).toBe(1);
  expect(await server.storage.inspect(key)).toBeUndefined();
  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.missing).toContainEqual({
    what: "screenshot",
    why: "expired",
    since: later.toISOString(),
  });
  const link = api.getAssetLink(upload.asset_id, { client: qa.client });
  expect((await failureOf(link)).code).toBe("not_found");
});

test("an upload that never finished counts as gone after a day, not before", async () => {
  const { report, uploads } = await newReport(qa.client, qa.project.id, { assets: image });
  expect((await cleanUp(server.worker, server.storage)).never_arrived).toBe(0);
  const tomorrow = new Date(Date.now() + DAY + 60_000);
  expect((await cleanUp(server.worker, server.storage, tomorrow)).never_arrived).toBe(1);
  expect((await cleanUp(server.worker, server.storage, tomorrow)).never_arrived).toBe(0);

  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.capture.assets).toMatchObject([
    { state: "gone", gone: { why: "never_arrived", since: tomorrow.toISOString() } },
  ]);
  const late = api.completeAsset(uploads[0]!.asset_id, { client: qa.client });
  expect((await failureOf(late)).code).toBe("not_found");
});

test("when storage fails, the file stays for the next run", async () => {
  const { report } = await newReport(qa.client, qa.project.id, { assets: image });
  const broken = { ...server.storage, remove: () => Promise.reject(new Error("storage is down")) };
  const later = new Date(Date.now() + 31 * DAY);
  expect(cleanUp(server.worker, broken, later)).rejects.toThrow("storage is down");
  await Bun.sleep(200);
  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.capture.assets[0]!.state).toBe("waiting_for_upload");
});

test("the worker's role can run jobs", async () => {
  const url = server.config.DATABASE_URL.replace("usetarsee_app", "usetarsee_worker");
  const boss = new PgBoss({ connectionString: url, max: 2, migrate: false, createSchema: false });
  await boss.start();
  try {
    await boss.schedule("clean-up", "7 * * * *");
    const ran = Promise.withResolvers<void>();
    await boss.work("clean-up", { pollingIntervalSeconds: 0.5 }, async () => ran.resolve());
    await boss.send("clean-up", {});
    await ran.promise;
  } finally {
    await boss.stop({ graceful: false });
  }
});
