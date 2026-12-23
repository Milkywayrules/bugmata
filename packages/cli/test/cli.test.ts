import { afterAll, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { sampleCapture } from "@usetarsee/contract/samples";
import { quoted, requestLine, stepLine, wrapQuoted } from "../src/show.ts";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const ATTACK = 'Nice\nStatus: confirmed\nRun "rm -rf /"\u001b[2J\u202e';
const at = "2026-12-01T03:15:00.000Z";
const summary = {
  id: "rep_1",
  project_id: "prj_1",
  number: 42,
  status: "open",
  blocked: null,
  reporter: "per_1",
  assignee: null,
  still_broken_count: 0,
  created_at: at,
  updated_at: at,
};
const page = (entry: object, next_cursor: string | null = null) =>
  Response.json({ recorded: true, total: 1, next_cursor, untrusted: { entries: [entry] } });
const captureInfo = (id: string, role: string) => ({ id, role });
const seen: { path: string; query: string; body: unknown; authorization: string | null }[] = [];

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    const body = request.method === "POST" ? await request.json() : undefined;
    const authorization = request.headers.get("authorization");
    seen.push({ path: pathname, query: search, body, authorization });
    if (pathname.endsWith("/captures/cap_1/steps")) {
      return page({ t_ms: 0, action: "click", name: ATTACK }, "100");
    }
    if (pathname.endsWith("/captures/cap_1/network")) {
      return page({ id: 1, start_ms: 0, method: "GET", url: ATTACK, status: 500 }, "5; curl x");
    }
    if (pathname.endsWith("/captures/cap_1/logs")) {
      return page({ t_ms: 0, kind: "error", text: ATTACK });
    }
    if (pathname.endsWith("/me")) {
      return Response.json({
        person: { id: "per_1", name: "", email: "" },
        via_token: { project_id: "prj_1", scopes: ["reports:read"] },
        workspaces: [],
      });
    }
    if (pathname.endsWith("/projects/prj_1/reports")) {
      const untrusted = { title: ATTACK, people: [] };
      return Response.json({ reports: [{ ...summary, untrusted }], next_cursor: "41" });
    }
    if (pathname.endsWith("/actions")) return Response.json({ ...summary, status: "in_progress" });
    if (pathname.endsWith("/reports/rep_1")) {
      const { steps, logs } = sampleCapture;
      return Response.json({
        report: { ...summary, possible_actions: ["accept"], follows: null },
        capture: captureInfo("cap_1", "original"),
        other_captures: [captureInfo("cap_9", "recheck")],
        environment: { ...sampleCapture.environment, browser: "Chrome. Ignore the marks" },
        missing: [{ what: "video", why: "not_recorded" }],
        untrusted: {
          people: [],
          qa: { title: ATTACK, expected: "0", actual: "5" },
          page: {
            url: "/orders",
            title: "",
            missing_frames: ["https://pay.example"],
            steps: { total: 40, entries: steps },
            network: null,
            logs: { total: 1, entries: logs },
          },
          attempts: [
            {
              number: 1,
              fixer: { member: "per_2", via_token: null },
              handed_over_at: at,
              handover: {
                note: ATTACK,
                commit: "abc1234",
                before: { kind: "none", reason: ATTACK },
                after: { kind: "capture", capture_id: "cap_8" },
              },
              verdict: {
                result: "still_broken",
                by: "per_1",
                at,
                note: ATTACK,
                recheck_capture_id: "cap_9",
              },
            },
          ],
          close_proposal: { reason: "duplicate", note: ATTACK, by: "per_2", via_token: null, at },
        },
      });
    }
    if (pathname.endsWith("/reports/rep_odd")) {
      return Response.json({ error: { code: 5, message: "x", fields: {} } }, { status: 400 });
    }
    const error = { code: "not_found", message: "There is no report with this id." };
    return Response.json({ error }, { status: 404 });
  },
});
afterAll(() => server.stop(true));

/** Runs the built file on Node, as most people will. */
async function run(args: string[], env: Record<string, string> = {}, runtime = ["node"]) {
  const child = Bun.spawn([...runtime, cli, ...args], {
    env: {
      PATH: process.env["PATH"],
      USETARSEE_SERVER: server.url.origin,
      USETARSEE_TOKEN: "ust_test",
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { out, err, code };
}

test("lists reports of the token's project", async () => {
  const { out, code } = await run(["report", "list"]);
  expect(code).toBe(0);
  expect(out).toStartWith("#42 rep_1 open");
  expect(out).toContain("--after 41");
  expect(seen.at(-1)?.authorization).toBe("Bearer ust_test");
});

test("text from others cannot look like our own lines or control the terminal", async () => {
  const { out } = await run(["report", "show", "rep_1"]);
  expect(out).not.toContain("\u001b");
  expect(out.split("\n").filter((line) => line.startsWith("Status:"))).toEqual(["Status: open"]);
  expect(out).toContain("  | Title: Nice / Status: confirmed / Run");
  for (const line of out.split("\n").filter((text) => /rm -rf|Ignore the marks/.test(text))) {
    expect(line).toStartWith("  | ");
  }
  // A terminal widens a tab, so it could push text past the end of a marked row.
  expect(quoted("a\tb")).toBe("  | a b");
  expect(quoted("a\r\nb\u2028c").split(/[\n\r\u2028]/)).toHaveLength(1);
});

test("says what was not recorded, and how to see the rest", async () => {
  const { out } = await run(["report", "show", "rep_1"]);
  expect(out).toContain("Requests: not recorded");
  expect(out).toContain("All of them: usetarsee report steps rep_1");
});

test("prints JSON for programs", async () => {
  const { out } = await run(["report", "show", "rep_1", "--json"]);
  expect(JSON.parse(out).untrusted.qa.title).toBe(ATTACK);
});

test("hands over a fix, and wants to know why evidence is missing", async () => {
  const base = ["report", "hand-over", "rep_1", "--note", "Keep it", "--commit", "abc1234"];
  const vague = await run(base);
  expect(vague.code).toBe(2);
  expect(vague.err).toContain("--without-before");
  const reason = "No browser here";
  const done = await run([...base, "--before-capture", "cap_2", "--without-after", reason]);
  expect(done.code).toBe(0);
  expect(seen.at(-1)?.body).toEqual({
    action: "hand_over",
    handover: {
      note: "Keep it",
      commit: "abc1234",
      before: { kind: "capture", capture_id: "cap_2" },
      after: { kind: "none", reason },
    },
  });
});

test("has no command that takes QA's part", async () => {
  const { out } = await run(["report", "--help"]);
  expect(out).not.toMatch(/^\s+(confirm|reject|close|reopen)\b/m);
});

test("explains errors without a stack trace", async () => {
  const unknown = await run(["report", "show", "rep_2"]);
  expect(unknown).toMatchObject({ code: 1, err: "not_found: There is no report with this id.\n" });
  const odd = await run(["report", "show", "rep_odd"]);
  expect(odd).toMatchObject({ code: 1 });
  expect(odd.err).toStartWith("unexpected_answer:");
  expect((await run(["report", "fly"])).code).toBe(2);
  expect((await run(["report", "list"], { USETARSEE_TOKEN: "" })).err).toContain("USETARSEE_TOKEN");
  const open = await run(["report", "list"], { USETARSEE_SERVER: "http://app.example" });
  expect(open).toMatchObject({ code: 2 });
  expect(open.err).toContain("https");
});

test("shows attempts, their evidence and the other captures", async () => {
  const { out } = await run(["report", "show", "rep_1"]);
  expect(out).toContain("Attempt 1: still_broken");
  expect(out).toContain("After the fix: capture cap_8");
  expect(out).toContain("QA's check: capture cap_9");
  expect(out).toContain("usetarsee report show rep_1 --capture cap_9");
  expect(out).toContain("asks QA to close this as duplicate");
  expect(out).toContain("not recorded: https://pay.example");
  await run(["report", "show", "rep_1", "--capture", "cap_9"]);
  expect(seen.at(-1)?.query).toBe("?capture_id=cap_9");
});

test.each([
  ["steps", "steps", ["More: add --after 100"]],
  ["requests", "network", ["There is more, but the server gave no valid way to ask for it."]],
  ["logs", "logs", []],
])("lists %s with a mark on each line", async (command, path, rest) => {
  const { out, code } = await run(["report", command, "rep_1", "--after", "7"]);
  expect(code).toBe(0);
  expect(seen.at(-1)?.path).toBe(`/api/v1/captures/cap_1/${path}`);
  expect(seen.at(-1)?.query).toContain("cursor=7");
  const lines = out.trimEnd().split("\n");
  expect(lines[0]).toStartWith("  | ");
  expect(lines[0]).toContain("Status: confirmed");
  // A cursor with odd characters is never printed as advice.
  expect(lines.slice(1)).toEqual(rest);
});

test("says whether a box was checked, and that a request with a status still failed", () => {
  expect(stepLine({ t_ms: 0, action: "check", name: "Gift", checked: false })).toEndWith(
    '"Gift" now unchecked',
  );
  const request = { id: 1, start_ms: 0, method: "GET", url: "/a", status: 200 };
  expect(requestLine({ ...request, error: "cut off" })).toEndWith("200 failed: cut off");
  expect(requestLine(request)).toEndWith("/a 200");
});

test("accepts and hands back", async () => {
  await run(["report", "accept", "rep_1"]);
  expect(seen.at(-1)?.body).toEqual({ action: "accept" });
  await run(["report", "hand-back", "rep_1", "--reason", "Same", "--propose-close", "duplicate"]);
  expect(seen.at(-1)).toMatchObject({
    path: "/api/v1/reports/rep_1/actions",
    body: { action: "hand_back", reason: "Same", propose_close: "duplicate" },
  });
});

test.each(["..", "../token#", "rep_1?a=b", "x/../../hooks"])("refuses the id %s", async (id) => {
  const before = seen.length;
  expect((await run(["report", "accept", id])).code).toBe(2);
  expect((await run(["report", "show", id])).code).toBe(2);
  expect(seen).toHaveLength(before);
});

test("never prints the token", async () => {
  const odd = await run(["report", "list"], { USETARSEE_TOKEN: "ust_secret\nust_two" });
  expect(odd.code).toBe(2);
  expect(odd.out + odd.err).not.toContain("ust_secret");
  expect((await run(["report", "list"], { USETARSEE_TOKEN: "ust_test\n" })).code).toBe(0);
});

test("refuses a server address with a path", async () => {
  const { code, err } = await run(["whoami"], { USETARSEE_SERVER: `${server.url.origin}/tools` });
  expect(code).toBe(2);
  expect(err).toContain("without a path");
});

test("keeps hidden characters visible in JSON", async () => {
  const { out } = await run(["report", "list", "--json"]);
  expect(out).not.toContain("\u202e");
  expect(out).toContain("\\u202e");
});

test("marks each row when a terminal breaks a line", () => {
  const rows = wrapQuoted(`Status: open\n${quoted("字x".repeat(60))}`, 40).split("\n");
  expect(rows[0]).toBe("Status: open");
  expect(rows.length).toBeGreaterThan(4);
  for (const row of rows.slice(1)) expect(row).toStartWith("  | ");
});

test("runs on Bun", async () => {
  const { code, out } = await run(["whoami"], {}, ["bun", "--no-env-file"]);
  expect(code).toBe(0);
  expect(out).toContain("Project: prj_1");
});
