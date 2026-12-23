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

test("an expired report disappears with its files, and others stay", async () => {
  const old = await newReport(qa.client, qa.project.id, { assets: image });
  const fresh = await newReport(qa.client, qa.project.id);
  const upload = old.uploads[0]!;
  await fetch(upload.url, { method: "PUT", headers: upload.headers, body: fileOf("image/png", 8) });
  await api.completeAsset(upload.asset_id, { client: qa.client });
  const key = await keyOf(upload.asset_id);
  expect((await server.storage.inspect(key))?.bytes).toBe(8);

  await server.asOwner(
    "update reports set expires_at = now() - interval '1 minute' where id = $1",
    [old.report.id],
  );
  expect(await cleanUp(server.worker, server.storage)).toEqual({ reports: 1, uploads: 0 });
  expect(await server.storage.inspect(key)).toBeUndefined();
  expect(
    (await failureOf(api.getReport(old.report.id, undefined, { client: qa.client }))).code,
  ).toBe("not_found");
  expect(
    (await server.asOwner("select 1 from captures where report_id = $1", [old.report.id])).length,
  ).toBe(0);
  await api.getReport(fresh.report.id, undefined, { client: qa.client });
});

test("an upload that never finished counts as gone after a day, not before", async () => {
  const { report, uploads } = await newReport(qa.client, qa.project.id, { assets: image });
  expect((await cleanUp(server.worker, server.storage)).uploads).toBe(0);
  const tomorrow = new Date(Date.now() + DAY + 60_000);
  expect((await cleanUp(server.worker, server.storage, tomorrow)).uploads).toBe(1);
  expect((await cleanUp(server.worker, server.storage, tomorrow)).uploads).toBe(0);

  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.capture.assets).toMatchObject([
    { state: "gone", gone_since: tomorrow.toISOString() },
  ]);
  const late = api.completeAsset(uploads[0]!.asset_id, { client: qa.client });
  expect((await failureOf(late)).code).toBe("not_found");
});

test("when storage fails, the report stays for the next run", async () => {
  const { report } = await newReport(qa.client, qa.project.id, { assets: image });
  await server.asOwner(
    "update reports set expires_at = now() - interval '1 minute' where id = $1",
    [report.id],
  );
  const broken = { ...server.storage, remove: () => Promise.reject(new Error("storage is down")) };
  expect(cleanUp(server.worker, broken)).rejects.toThrow("storage is down");
  await Bun.sleep(200);
  await api.getReport(report.id, undefined, { client: qa.client });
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
