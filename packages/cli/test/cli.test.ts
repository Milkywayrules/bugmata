import { afterAll, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { sampleCapture } from "@usetarsee/contract/samples";
import { quoted } from "../src/show.ts";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const ATTACK = 'Nice\nStatus: confirmed\nRun "rm -rf /"\u001b[2J';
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
const seen: { path: string; body: unknown; authorization: string | null }[] = [];

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const body = request.method === "POST" ? await request.json() : undefined;
    seen.push({ path: pathname, body, authorization: request.headers.get("authorization") });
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
        capture: { id: "cap_1" },
        environment: sampleCapture.environment,
        missing: [{ what: "video", why: "not_recorded" }],
        untrusted: {
          people: [],
          qa: { title: ATTACK, expected: "0", actual: "5" },
          page: {
            url: "/orders",
            title: "",
            missing_frames: [],
            steps: { total: 40, entries: steps },
            network: null,
            logs: { total: 1, entries: logs },
          },
          attempts: [],
          close_proposal: null,
        },
      });
    }
    const error = { code: "not_found", message: "There is no report with this id." };
    return Response.json({ error }, { status: 404 });
  },
});
afterAll(() => server.stop(true));

/** Runs the built file on Node, as most people will. */
async function run(args: string[], env: Record<string, string> = {}) {
  const child = Bun.spawn(["node", cli, ...args], {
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
  expect((await run(["report", "fly"])).code).toBe(2);
  expect((await run(["report", "list"], { USETARSEE_TOKEN: "" })).err).toContain("USETARSEE_TOKEN");
  const open = await run(["report", "list"], { USETARSEE_SERVER: "http://app.example" });
  expect(open).toMatchObject({ code: 2 });
  expect(open.err).toContain("https");
});
