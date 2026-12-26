import { describe, expect, test } from "bun:test";
import * as api from "@bugmata/contract/client";
import { sql } from "drizzle-orm";
import { asPerson, assertLimitedRole, connect } from "../src/db/client.ts";
import { captures, reports } from "../src/db/schema.ts";
import { devEnv } from "../../../scripts/dev-env.ts";
import { failureOf, newReport, startApi } from "./setup.ts";

const server = await startApi();
const ana = await server.signIn("ana@example.test");
const eve = await server.signIn("eve@example.test");
const mine = await newReport(ana.client, ana.project.id, {
  assets: [{ kind: "screenshot", media_type: "image/png", bytes: 10, taken_ms: 1 }],
});
const assetId = mine.uploads[0]!.asset_id;
const second = await api.createProject(
  ana.workspace.id,
  { name: "Second" },
  { client: ana.client },
);

/** Every call that reaches a report, tried by someone who may not. */
const attacks = (client: api.ClientSettings): Record<string, () => Promise<unknown>> => ({
  listMembers: () => api.listMembers(ana.workspace.id, { client }),
  createProject: () => api.createProject(ana.workspace.id, { name: "x" }, { client }),
  createToken: () =>
    api.createToken(ana.project.id, { name: "x", scopes: ["reports:read"] }, { client }),
  createReport: () => newReport(client, ana.project.id),
  listReports: () => api.listReports(ana.project.id, undefined, { client }),
  getReport: () => api.getReport(mine.report.id, undefined, { client }),
  getHistory: () => api.getHistory(mine.report.id, { client }),
  listSteps: () => api.listSteps(mine.capture_id, undefined, { client }),
  listNetwork: () => api.listNetwork(mine.capture_id, undefined, { client }),
  listLogs: () => api.listLogs(mine.capture_id, undefined, { client }),
  addFiles: () =>
    api.addFiles(
      mine.report.id,
      { files: [{ kind: "screenshot", media_type: "image/png", bytes: 1 }] },
      { client },
    ),
  completeAsset: () => api.completeAsset(assetId, { client }),
  getAssetLink: () => api.getAssetLink(assetId, { client }),
  deleteReport: () => api.deleteReport(mine.report.id, { client }),
  renameWorkspace: () => api.renameWorkspace(ana.workspace.id, { name: "x" }, { client }),
  updateMember: () =>
    api.updateMember(ana.workspace.id, ana.me.person.id, { is_qa: false }, { client }),
  removeMember: () => api.removeMember(ana.workspace.id, ana.me.person.id, { client }),
  listInvitations: () => api.listInvitations(ana.workspace.id, { client }),
  createInvitation: () =>
    api.createInvitation(ana.workspace.id, { email: "x@example.test" }, { client }),
  revokeInvitation: () => api.revokeInvitation(ana.workspace.id, "inv_x", { client }),
  answerConnection: () =>
    api.answerConnection(
      {
        answer: "allow",
        client: "cli",
        redirect_uri: "http://127.0.0.1:5000/callback",
        state: "s".repeat(20),
        code_challenge: "c".repeat(43),
        name: "x",
        project_id: ana.project.id,
      },
      { client },
    ),
  actOnReport: () => api.actOnReport(mine.report.id, { action: "accept" }, { client }),
});

describe("another workspace", () => {
  for (const [name, attack] of Object.entries(attacks(eve.client))) {
    test(`${name} finds nothing`, async () => {
      expect((await failureOf(attack())).code).toBe("not_found");
    });
  }

  test("a follow-up cannot point at it", async () => {
    const call = api.createReport(
      eve.project.id,
      {
        title: "x",
        expected: "x",
        actual: "x",
        follows: mine.report.id,
        capture: { ...(await import("@bugmata/contract/samples")).sampleCapture } as never,
      },
      { client: eve.client },
    );
    expect((await failureOf(call)).code).toBe("not_found");
  });
});

describe("tokens", () => {
  test("a token for one project cannot open another project of the same person", async () => {
    const token = await server.tokenFor(ana.client, second.id, [
      "reports:read",
      "reports:create",
      "reports:work",
    ]);
    for (const [name, attack] of Object.entries(attacks(token))) {
      expect([name, (await failureOf(attack())).status]).not.toEqual([name, 200]);
    }
    const me = await api.getMe({ client: token });
    expect(me.workspaces.flatMap((workspace) => workspace.projects.map(({ id }) => id))).toEqual([
      second.id,
    ]);
  });

  test("the extension's token can send and nothing else", async () => {
    const token = await server.tokenFor(ana.client, ana.project.id, ["reports:create"]);
    await newReport(token, ana.project.id);
    for (const name of [
      "listReports",
      "getReport",
      "listLogs",
      "getAssetLink",
      "actOnReport",
      "addFiles",
      "createToken",
      "deleteReport",
      "updateMember",
      "removeMember",
      "createInvitation",
      "answerConnection",
    ]) {
      expect((await failureOf(attacks(token)[name]!())).code).toBe("not_allowed");
    }
  });

  test("a revoked, expired or invented token does not work", async () => {
    const token = await server.tokenFor(ana.client, ana.project.id, ["reports:read"]);
    await api.getMe({ client: token });
    const { tokens } = await api.listTokens(ana.project.id, { client: ana.client });
    expect(tokens[0]!.last_used_at).not.toBeNull();
    expect(
      (await failureOf(api.revokeToken(ana.project.id, tokens[0]!.id, { client: eve.client })))
        .code,
    ).toBe("not_found");
    await api.revokeToken(ana.project.id, tokens[0]!.id, { client: ana.client });
    expect((await failureOf(api.getMe({ client: token }))).code).toBe("not_signed_in");

    const expired = await server.tokenFor(ana.client, ana.project.id, ["reports:read"]);
    await server.asOwner("update access_tokens set expires_at = now() - interval '1 second'");
    expect((await failureOf(api.getMe({ client: expired }))).code).toBe("not_signed_in");
    const invented = { ...expired, token: `bgm_${"a".repeat(43)}` };
    expect((await failureOf(api.getMe({ client: invented }))).code).toBe("not_signed_in");
  });

  test("a token dies when its person leaves the workspace", async () => {
    const leaver = await server.signIn("leaver@example.test");
    const token = await server.tokenFor(leaver.client, leaver.project.id, ["reports:read"]);
    await server.asOwner("delete from memberships where user_id = $1", [leaver.me.person.id]);
    expect((await failureOf(api.getMe({ client: token }))).code).toBe("not_signed_in");
  });

  test("the database holds no usable secret", async () => {
    const token = await server.tokenFor(ana.client, ana.project.id, ["reports:read"]);
    const rows = await server.asOwner("select * from access_tokens");
    expect(JSON.stringify(rows)).not.toContain(token.token!);
  });
});

describe("the database itself", () => {
  test("shows nothing without a person", async () => {
    expect(await server.db.select().from(reports)).toEqual([]);
  });

  test("shows only the rows of this person, even without a filter", async () => {
    const seen = await asPerson(server.db, { userId: eve.me.person.id }, (tx) =>
      tx.select().from(captures),
    );
    expect(seen).toEqual([]);
  });

  test("the person does not stay behind on the connection", async () => {
    await asPerson(server.db, { userId: ana.me.person.id }, (tx) => tx.select().from(reports));
    const rows = await Promise.all(
      Array.from({ length: 20 }, () => server.db.select().from(reports)),
    );
    expect(rows.flat()).toEqual([]);
  });

  test("refuses to write into another workspace", async () => {
    const write = asPerson(server.db, { userId: eve.me.person.id }, (tx) =>
      tx.execute(
        sql`insert into projects (id, workspace_id, name) values ('prj_x', ${ana.workspace.id}, 'x')`,
      ),
    );
    await expect(write).rejects.toThrow();
  });

  test("history cannot be changed", async () => {
    const write = asPerson(server.db, { userId: ana.me.person.id }, (tx) =>
      tx.execute(sql`update events set note = 'x'`),
    );
    await expect(write).rejects.toThrow();
  });

  test("every table in the product has row security", async () => {
    const open = await server.asOwner(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity order by 1",
    );
    // Better Auth needs these before it knows who is asking.
    expect(open.map((row) => row.relname)).toEqual([
      "accounts",
      "rate_limits",
      "sessions",
      "users",
      "verifications",
    ]);
  });

  test("the server refuses to start as the owner", async () => {
    const owner = connect(devEnv("postgres").DB_ADMIN_URL, 1);
    await expect(assertLimitedRole(owner.db)).rejects.toThrow("row security");
    await expect(assertLimitedRole(server.db)).resolves.toBeUndefined();
    await Bun.sleep(100);
    await owner.pool.end();
  });
});
