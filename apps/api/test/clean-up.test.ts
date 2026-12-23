import { expect, test } from "bun:test";
import { PgBoss } from "pg-boss";
import * as api from "@usetarsee/contract/client";
import { sql } from "drizzle-orm";
import { cleanUp } from "../src/jobs.ts";
import { failureOf, fileOf, newReport, startApi } from "./setup.ts";

const server = await startApi();
const qa = await server.signIn("qa@example.test");
// Some tests let the worker run a month ahead, and it removes old sessions too.
await server.asOwner("update sessions set expires_at = now() + interval '60 days'");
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
  expect(await cleanUp(server.worker, server.storage)).toEqual({
    expired: 0,
    never_arrived: 0,
    deleted: 0,
  });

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

test("one file that cannot be removed stops no other", async () => {
  const stuck = await newReport(qa.client, qa.project.id, { assets: image });
  const others = await Promise.all(
    [1, 2, 3].map(() => newReport(qa.client, qa.project.id, { assets: image })),
  );
  await api.deleteReport(others[0]!.report.id, { client: qa.client });
  await api.deleteReport(others[1]!.report.id, { client: qa.client });
  const bad = new Set([
    await keyOf(stuck.uploads[0]!.asset_id),
    await keyOf(others[0]!.uploads[0]!.asset_id),
  ]);
  const picky = {
    ...server.storage,
    remove: async (key: string) => {
      if (bad.has(key)) throw new Error("this file is stuck");
      await server.storage.remove(key);
    },
  };
  const later = new Date(Date.now() + 2 * DAY);
  await expect(cleanUp(server.worker, picky, later)).rejects.toThrow("this file is stuck");
  const left = await server.asOwner("select id from reports where id = any($1)", [
    others.map(({ report }) => report.id),
  ]);
  expect(left.map(({ id }) => id).toSorted()).toEqual(
    [others[0]!.report.id, others[2]!.report.id].toSorted(),
  );
  const stateOf = async (id: string) =>
    (await api.getReport(id, undefined, { client: qa.client })).capture.assets[0]!.state;
  expect(await stateOf(others[2]!.report.id)).toBe("gone");
  expect(await stateOf(stuck.report.id)).toBe("waiting_for_upload");
  expect((await cleanUp(server.worker, server.storage, later)).deleted).toBe(1);
});

test("many files go in one run, and a storage that is down ends it early", async () => {
  const { uploads } = await newReport(qa.client, qa.project.id, { assets: image });
  const later = new Date(Date.now() + 2 * DAY);
  await server.asOwner(
    `insert into assets select (jsonb_populate_record(a, jsonb_build_object(
      'id', a.id || n, 'storage_key', 'copy/' || n))).* from assets a, generate_series(1, 150) n where a.id = $1`,
    [uploads[0]!.asset_id],
  );
  const tries: string[] = [];
  const run = (fails: () => boolean) => {
    tries.length = 0;
    const remove = async (key: string) => {
      tries.push(key);
      if (fails()) throw new Error("no answer");
    };
    return cleanUp(server.worker, { ...server.storage, remove }, later);
  };
  await expect(run(() => true)).rejects.toThrow("25 could");
  expect(tries).toHaveLength(25);
  await expect(run(() => tries.length % 2 === 0)).rejects.toThrow("75 could");
  expect(tries).toHaveLength(151);
  expect(new Set(tries).size).toBe(151);
  expect((await run(() => false)).never_arrived).toBe(75);
});

test("the worker cannot read reports, people or limits", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const seen = await server.worker.execute(sql`select id from reports where id = ${report.id}`);
  expect(seen.rows).toEqual([]);
  const gone = await server.worker.execute(sql`delete from reports where id = ${report.id}`);
  expect(gone.rowCount).toBe(0);
  const closed = [
    sql`select title from reports`,
    sql`select email from invitations`,
    sql`select user_id from connection_codes`,
    sql`select key from counters`,
    sql`select name from users`,
    sql`select token from sessions`,
    sql`select identifier from verifications`,
    sql`select secret_hash from access_tokens`,
  ];
  for (const query of closed) {
    const { cause } = await server.worker.execute(query).then(
      () => ({ cause: "it worked" }),
      (error: Error) => error,
    );
    expect(String(cause)).toContain("permission denied");
  }
});

test("a deleted report is erased with its files, after late uploads", async () => {
  const { report, uploads } = await newReport(qa.client, qa.project.id, { assets: image });
  const upload = uploads[0]!;
  const key = await keyOf(upload.asset_id);
  await api.deleteReport(report.id, { client: qa.client });
  const late = api.completeAsset(upload.asset_id, { client: qa.client });
  expect((await failureOf(late)).code).toBe("not_found");
  expect((await cleanUp(server.worker, server.storage)).deleted).toBe(0);
  const sent = await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: fileOf("image/png", 8),
  });
  expect(sent.ok).toBe(true);

  const later = new Date(Date.now() + 61 * 60_000);
  const broken = { ...server.storage, remove: () => Promise.reject(new Error("storage is down")) };
  await expect(cleanUp(server.worker, broken, later)).rejects.toThrow("storage is down");
  expect((await cleanUp(server.worker, server.storage, later)).deleted).toBe(1);
  expect(await server.storage.inspect(key)).toBeUndefined();
  for (const table of ["captures", "assets", "events"]) {
    expect(
      await server.asOwner(`select 1 from ${table} where report_id = $1`, [report.id]),
    ).toEqual([]);
  }
});

test("old invitations, codes, tokens, sessions and counters go, and fresh ones stay", async () => {
  await api.createInvitation(
    qa.workspace.id,
    { email: "late@example.test" },
    { client: qa.client },
  );
  await api.answerConnection(
    {
      answer: "allow",
      client: "cli",
      redirect_uri: "http://127.0.0.1:5000/callback",
      state: "s".repeat(20),
      code_challenge: "c".repeat(43),
      name: "x",
      project_id: qa.project.id,
    },
    { client: qa.client },
  );
  await server.tokenFor(qa.client, qa.project.id, ["reports:read"]);
  await server.post("/api/auth/email-otp/send-verification-otp", {
    email: "never@example.test",
    type: "sign-in",
  });
  const count = async () =>
    (
      await server.asOwner(
        "select (select count(*) from invitations)::int as invitations, (select count(*) from connection_codes)::int as codes, (select count(*) from access_tokens)::int as tokens, (select count(*) from sessions)::int as sessions, (select count(*) from verifications)::int as verifications, (select count(*) from counters)::int as counters",
      )
    )[0];
  const before = await count();
  expect(before).toMatchObject({
    invitations: 1,
    codes: 1,
    tokens: 1,
    sessions: 1,
    verifications: 1,
  });
  await cleanUp(server.worker, server.storage);
  expect(await count()).toEqual(before);
  await cleanUp(server.worker, server.storage, new Date(Date.now() + 121 * DAY));
  expect(await count()).toEqual({
    invitations: 0,
    codes: 0,
    tokens: 0,
    sessions: 0,
    verifications: 0,
    counters: 0,
  });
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
