import { expect, test } from "bun:test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture, sampleScreenshot } from "@usetarsee/contract/samples";
import { failureOf, fileOf, newReport, startApi } from "./setup.ts";

const server = await startApi();
const qa = await server.signIn("qa@example.test");
const agent = await server.tokenFor(qa.client, qa.project.id, ["reports:read", "reports:work"]);
const none = { kind: "none" as const, reason: "Not possible in this test" };
const handover = { commit: "abc1234", note: "Keep the discount", before: none, after: none };

const act = (client: api.ClientSettings, id: string, action: api.Action) =>
  api.actOnReport(id, action, { client });

test("a new person has one workspace with one project, and may confirm fixes", () => {
  expect(qa.me.workspaces).toHaveLength(1);
  expect(qa.workspace).toMatchObject({ role: "owner", is_qa: true });
  expect(qa.workspace.projects).toHaveLength(1);
});

test("the whole loop: capture, accept, hand over, reject, fix again, confirm", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  expect(report).toMatchObject({ status: "open", number: 1 });

  const shown = await api.getReport(report.id, undefined, { client: agent });
  expect(shown.summary).toEqual({ steps: 4, requests: 3, failed_requests: 1, uncaught_errors: 1 });
  expect(shown.untrusted.page.steps?.entries).toHaveLength(4);
  expect(shown.report.possible_actions).toEqual(["assign", "accept"]);

  const accepted = await act(agent, report.id, { action: "accept" });
  expect(accepted.assignee).toEqual({ member: qa.me.person.id, via_token: true });
  expect((await act(agent, report.id, { action: "hand_over", handover })).status).toBe("fix_ready");
  expect((await failureOf(act(agent, report.id, { action: "confirm", attempt: 1 }))).code).toBe(
    "not_allowed",
  );

  const rejected = await act(qa.client, report.id, {
    action: "still_broken",
    attempt: 1,
    note: "Same total",
  });
  expect(rejected).toMatchObject({ status: "open", assignee: null, still_broken_count: 1 });

  await act(agent, report.id, { action: "accept" });
  await act(agent, report.id, {
    action: "hand_over",
    handover: { ...handover, commit: "def5678" },
  });
  // QA still had the first attempt on screen.
  expect((await failureOf(act(qa.client, report.id, { action: "confirm", attempt: 1 }))).code).toBe(
    "wrong_status",
  );
  const confirmed = await act(qa.client, report.id, { action: "confirm", attempt: 2 });
  expect(confirmed.status).toBe("confirmed");

  const done = await api.getReport(report.id, undefined, { client: qa.client });
  expect(done.untrusted.attempts.map((attempt) => attempt.verdict?.result)).toEqual([
    "still_broken",
    "fixed",
  ]);
  expect(done.untrusted.attempts.map((attempt) => attempt.handover.commit)).toEqual([
    "abc1234",
    "def5678",
  ]);
  const { entries } = await api.getHistory(report.id, { client: qa.client });
  expect(entries.map((entry) => entry.what)).toEqual([
    "created",
    "accept",
    "hand_over",
    "still_broken",
    "accept",
    "hand_over",
    "confirm",
  ]);
  expect(entries[2]!.untrusted.note).toEqual({ source: "fixer", text: "Keep the discount" });
  expect(entries[3]!.untrusted.note).toEqual({ source: "qa", text: "Same total" });
});

test("after three failed fixes, a person has to allow each further attempt", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  let attempt = 0;
  const tryAndFail = async () => {
    await act(agent, report.id, { action: "accept" });
    await act(agent, report.id, { action: "hand_over", handover });
    attempt += 1;
    return act(qa.client, report.id, { action: "still_broken", attempt, note: "No" });
  };
  await tryAndFail();
  expect((await failureOf(act(qa.client, report.id, { action: "allow_attempt" }))).code).toBe(
    "wrong_status",
  );
  await tryAndFail();
  expect(await tryAndFail()).toMatchObject({ still_broken_count: 3, blocked: "attempt_limit" });

  expect((await failureOf(act(agent, report.id, { action: "accept" }))).code).toBe("needs_person");
  expect((await failureOf(act(agent, report.id, { action: "allow_attempt" }))).code).toBe(
    "not_allowed",
  );
  const allowed = await act(qa.client, report.id, { action: "allow_attempt" });
  expect(allowed).toMatchObject({ status: "open", blocked: null });
  // One permission is for one attempt.
  expect(await tryAndFail()).toMatchObject({ still_broken_count: 4, blocked: "attempt_limit" });

  await act(qa.client, report.id, { action: "allow_attempt" });
  await act(agent, report.id, { action: "accept" });
  await act(agent, report.id, { action: "hand_over", handover });
  attempt += 1;
  expect(
    await act(qa.client, report.id, { action: "cannot_check", attempt, note: "No build" }),
  ).toMatchObject({ still_broken_count: 4, blocked: "attempt_limit" });

  await act(qa.client, report.id, { action: "close", reason: "wont_fix" });
  const reopened = await act(qa.client, report.id, { action: "reopen", note: "It matters now" });
  expect(reopened).toMatchObject({ still_broken_count: 0, blocked: null });
});

test("a fixer can propose to close, and then only QA moves the report", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const propose = async () => {
    await act(agent, report.id, { action: "accept" });
    return act(agent, report.id, {
      action: "hand_back",
      reason: "The page says so",
      propose_close: "not_a_bug",
    });
  };
  expect(await propose()).toMatchObject({
    status: "open",
    assignee: null,
    blocked: "close_proposed",
  });
  const shown = await api.getReport(report.id, undefined, { client: agent });
  expect(shown.untrusted.close_proposal).toMatchObject({
    reason: "not_a_bug",
    note: "The page says so",
    via_token: true,
  });
  expect(shown.report.possible_actions).toEqual(["assign"]);
  expect((await failureOf(act(agent, report.id, { action: "accept" }))).code).toBe("wrong_status");
  expect(
    (await failureOf(act(agent, report.id, { action: "decline_close", note: "No" }))).code,
  ).toBe("not_allowed");

  const declined = await act(qa.client, report.id, { action: "decline_close", note: "It is one" });
  expect(declined.blocked).toBeNull();
  await propose();
  const closed = await act(qa.client, report.id, { action: "close", reason: "duplicate" });
  expect(closed).toMatchObject({ status: "closed", blocked: null });
  const { entries } = await api.getHistory(report.id, { client: qa.client });
  expect(entries.flatMap((entry) => entry.close_reason ?? [])).toEqual([
    "not_a_bug",
    "not_a_bug",
    "duplicate",
  ]);
});

test("QA cannot close a report while someone works on it", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  await act(agent, report.id, { action: "accept" });
  const close = act(qa.client, report.id, { action: "close", reason: "wont_fix" });
  expect((await failureOf(close)).code).toBe("wrong_status");
});

test("a capture with only a screenshot says that the rest was not recorded", async () => {
  const { report, capture_id } = await api.createReport(
    qa.project.id,
    { title: "Total", expected: "0", actual: "5", capture: sampleScreenshot },
    { client: qa.client },
  );
  const shown = await api.getReport(report.id, undefined, { client: agent });
  expect(shown.untrusted.page).toMatchObject({ steps: null, network: null, logs: null });
  expect(shown.summary).toEqual({
    steps: null,
    requests: null,
    failed_requests: null,
    uncaught_errors: null,
  });
  for (const what of ["steps", "network", "logs", "video"] as const) {
    expect(shown.missing).toContainEqual({ what, why: "not_recorded" });
  }
  const steps = await api.listSteps(capture_id, undefined, { client: agent });
  expect(steps).toMatchObject({ recorded: false, total: 0, next_cursor: null });
});

test("a fixer's token cannot send QA's proof", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const send = (client: api.ClientSettings) =>
    api.addCapture(
      report.id,
      { role: "recheck", capture: { ...sampleCapture, client_id: crypto.randomUUID() } },
      { client },
    );
  expect((await failureOf(send(agent))).code).toBe("not_allowed");
  const extension = await server.tokenFor(qa.client, qa.project.id, ["reports:create"]);
  expect((await send(extension)).capture.role).toBe("recheck");
});

test("only one of many simultaneous accepts wins", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const answers = await Promise.allSettled(
    Array.from({ length: 8 }, () => act(agent, report.id, { action: "accept" })),
  );
  expect(answers.filter((answer) => answer.status === "fulfilled")).toHaveLength(1);
});

test("sending the same capture again gives the same report", async () => {
  const client_id = crypto.randomUUID();
  const answers = await Promise.all(
    [1, 2, 3].map(() => newReport(qa.client, qa.project.id, { client_id })),
  );
  expect(new Set(answers.map((answer) => answer.report.id)).size).toBe(1);
  const next = await newReport(qa.client, qa.project.id);
  expect(next.report.number).toBe(answers[0]!.report.number + 1);
});

test("files go straight to storage, and only complete files count", async () => {
  const image = fileOf("image/png", 2048);
  const { report, uploads } = await newReport(qa.client, qa.project.id, {
    assets: [{ kind: "screenshot", media_type: "image/png", bytes: image.length, taken_ms: 9000 }],
  });
  const upload = uploads[0]!;
  const complete = () => api.completeAsset(upload.asset_id, { client: qa.client });
  expect((await failureOf(complete())).code).toBe("upload_incomplete");

  const tooLarge = new Uint8Array(4096);
  const put = (body: Uint8Array<ArrayBuffer>) =>
    fetch(upload.url, { method: upload.method, headers: upload.headers, body });
  expect((await put(tooLarge)).status).toBe(403);
  // The right size, but a web page.
  const page = new TextEncoder().encode("<script>1</script>".padEnd(image.length));
  expect((await put(page)).status).toBe(200);
  expect((await failureOf(complete())).message).toContain("type");

  expect((await put(image)).status).toBe(200);
  expect((await complete()).state).toBe("ready");
  // The address still works, but nobody can swap a file that we checked.
  expect((await put(page)).status).toBe(412);

  const { url } = await api.getAssetLink(upload.asset_id, { client: agent });
  const file = await fetch(url);
  expect(file.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(image);
  const unsigned = await fetch(url.split("?")[0]!);
  expect(unsigned.status).toBe(403);

  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.capture.assets[0]).toMatchObject({
    kind: "screenshot",
    state: "ready",
    start_ms: 9000,
  });
});

test("repeating a report gives the uploads that are missing, each with its place", async () => {
  const bytes = [40, 50, 60, 70];
  const change = {
    client_id: crypto.randomUUID(),
    assets: bytes.map((size, i) => ({
      kind: "screenshot",
      media_type: "image/png",
      bytes: size,
      taken_ms: i,
    })),
  };
  const first = await newReport(qa.client, qa.project.id, change);
  expect(first.uploads.map((upload) => upload.index)).toEqual([0, 1, 2, 3]);
  const send = async (upload: api.Upload) => {
    const body = fileOf("image/png", bytes[upload.index]!);
    const answer = await fetch(upload.url, { method: "PUT", headers: upload.headers, body });
    expect(answer.status).toBe(200);
    await api.completeAsset(upload.asset_id, { client: qa.client });
  };
  await send(first.uploads[1]!);
  const again = await newReport(qa.client, qa.project.id, change);
  expect(again.uploads.map((upload) => upload.index)).toEqual([0, 2, 3]);
  await Promise.all(again.uploads.map(send));
  const shown = await api.getReport(first.report.id, undefined, { client: qa.client });
  expect(shown.capture.assets.map((asset) => asset.bytes)).toEqual(bytes);
  expect(shown.capture.assets.every((asset) => asset.state === "ready")).toBe(true);
});

test("a capture sent to two reports at once lands on one", async () => {
  const reports = await Promise.all([1, 2].map(() => newReport(qa.client, qa.project.id)));
  const capture = { ...sampleCapture, client_id: crypto.randomUUID() };
  const answers = await Promise.allSettled(
    reports.map(({ report }) =>
      api.addCapture(report.id, { role: "before", capture }, { client: qa.client }),
    ),
  );
  const refused = answers.filter((answer) => answer.status === "rejected");
  expect(refused.map((answer) => answer.reason.code)).toEqual(["invalid_request"]);
});

test("history says who was assigned", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  await act(qa.client, report.id, { action: "assign", member: qa.me.person.id });
  await act(qa.client, report.id, { action: "assign", member: null });
  const { entries } = await api.getHistory(report.id, { client: qa.client });
  expect(entries.map((entry) => entry.member)).toEqual([undefined, qa.me.person.id, null]);
});

test("a handover takes only finished evidence from the same report", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const other = await newReport(qa.client, qa.project.id);
  await act(agent, report.id, { action: "accept" });
  const handOver = (after: api.Evidence) =>
    act(agent, report.id, { action: "hand_over", handover: { ...handover, after } });

  const video = fileOf("video/webm", 100);
  const files = [{ kind: "video" as const, media_type: "video/webm" as const, bytes: 100 }];
  const made = await api.addFiles(report.id, { files }, { client: agent });
  const file_ids = [made.files[0]!.id];
  expect((await failureOf(handOver({ kind: "files", file_ids }))).code).toBe("upload_incomplete");

  const elsewhere = await api.addFiles(other.report.id, { files }, { client: agent });
  const wrong = { kind: "files" as const, file_ids: [elsewhere.files[0]!.id] };
  expect((await failureOf(handOver(wrong))).code).toBe("invalid_request");
  const original = { kind: "capture" as const, capture_id: other.capture_id };
  expect((await failureOf(handOver(original))).code).toBe("invalid_request");

  const upload = made.uploads[0]!;
  await fetch(upload.url, { method: "PUT", headers: upload.headers, body: video });
  await api.completeAsset(file_ids[0]!, { client: agent });
  expect((await handOver({ kind: "files", file_ids })).status).toBe("fix_ready");
});

test("long lists come in pages", async () => {
  const logs = Array.from({ length: 45 }, (_, i) => ({
    t_ms: i,
    kind: "log" as const,
    text: `${i}`,
  }));
  const { capture_id } = await newReport(qa.client, qa.project.id, { logs });
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listLogs(capture_id, { limit: 20, cursor }, { client: agent });
    expect(page.total).toBe(45);
    seen.push(...page.untrusted.entries.map((entry) => entry.text));
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  expect(seen).toEqual(logs.map((log) => log.text));

  const all: number[] = [];
  let next: string | undefined;
  do {
    const page = await api.listReports(
      qa.project.id,
      { limit: 3, cursor: next },
      { client: agent },
    );
    all.push(...page.reports.map((report) => report.number));
    next = page.next_cursor ?? undefined;
  } while (next);
  expect(all).toEqual(all.toSorted((a, b) => b - a));
  expect(new Set(all).size).toBe(all.length);
});

test("a capture with a typed value is refused, and the answer does not repeat it", async () => {
  const steps = [{ t_ms: 1, action: "type", value: "hunter2" }];
  const failure = await failureOf(newReport(qa.client, qa.project.id, { steps }));
  expect(failure.code).toBe("invalid_request");
  expect(failure.fields[0]?.path).toBe("capture.steps.0.value");
  expect(JSON.stringify([failure.message, failure.fields, server.logs])).not.toContain("hunter2");
});

test("the sample capture survives the way to the database unchanged", async () => {
  const { report } = await newReport(qa.client, qa.project.id);
  const shown = await api.getReport(report.id, undefined, { client: qa.client });
  expect(shown.untrusted.page.steps?.entries).toEqual(sampleCapture.steps as never);
  expect(shown.environment).toEqual(sampleCapture.environment);
});
