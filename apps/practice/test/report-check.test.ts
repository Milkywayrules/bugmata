import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { captureSchema, REPORT_SCHEMA, reportSchema, TRUST_NOTICE } from "@usetarsee/contract";
import { sampleCapture } from "@usetarsee/contract/samples";
import { bugs } from "../src/bugs.ts";
import {
  accessToken,
  account,
  cardNumber,
  noteText,
  plantedSecrets,
} from "../src/planted-secrets.ts";
import { lacks, leaks, type FullReport } from "./report-check.ts";

const bug = (id: string) => bugs.find((candidate) => candidate.id === id)!;

/** Everything from the contract's sample that these checks do not look at. */
const { environment } = captureSchema.parse(sampleCapture);

function sample(id: string, change: (sample: FullReport) => void = () => {}): FullReport {
  const { title, expected, actual, evidence } = bug(id);
  const steps = evidence.actions.map((action) => ({ t_ms: 0, action, ...evidence.pressed }));
  const network = (evidence.requests ?? []).flatMap(({ method, path, status, times }) =>
    Array.from({ length: times }, (_, i) => ({
      id: i + 1,
      start_ms: i * 10,
      // Later requests end earlier, as in a search that was overtaken.
      end_ms: 1000 - i * 10,
      method,
      url: `${path}?q=[masked]`,
      status,
    })),
  );
  const logs = evidence.error
    ? [
        {
          t_ms: 0,
          kind: "exception" as const,
          text: `${evidence.error}: something`,
          truncated: false,
        },
      ]
    : [];
  const full: FullReport = {
    report: reportSchema.parse({
      schema: REPORT_SCHEMA,
      trust_notice: TRUST_NOTICE,
      report: {
        id: "rep_1",
        project_id: "prj_1",
        number: 1,
        status: "open",
        reporter: "mem_1",
        assignee: null,
        still_broken_count: 0,
        created_at: sampleCapture.captured_at,
        updated_at: sampleCapture.captured_at,
        blocked: null,
        possible_actions: ["accept"],
        previous_fixer: null,
        close_reason: null,
        follows: null,
      },
      capture: {
        id: "cap_1",
        role: "original",
        kind: "recording",
        by: "mem_1",
        captured_at: sampleCapture.captured_at,
        duration_ms: 1000,
        extension_version: "0.0.1",
        assets: [],
      },
      other_captures: [],
      files: [],
      summary: { steps: 0, requests: 0, failed_requests: 0, uncaught_errors: 0 },
      environment: { ...environment, timezone: "Asia/Jakarta", viewport: [700, 600] },
      missing: [{ what: "request_bodies", why: "never_collected" }],
      redactions: sampleCapture.redactions,
      untrusted: {
        people: [],
        qa: { title, expected, actual },
        page: {
          ...sampleCapture.page,
          missing_frames: [],
          steps: { total: 0, entries: [] },
          network: { total: 0, entries: [] },
          logs: { total: 0, entries: [] },
        },
        attempts: [],
        close_proposal: null,
      },
    }),
    steps,
    network,
    logs,
  };
  change(full);
  return full;
}

describe("lacks", () => {
  for (const { id } of bugs) {
    test(`accepts a complete report for ${id}`, () =>
      assert.deepEqual(lacks(sample(id), bug(id)), []));
  }

  const incomplete: [string, string, (sample: FullReport) => void, RegExp][] = [
    [
      "a click that could be on any row",
      "wrong-order",
      (r) => {
        r.steps = r.steps.map(({ t_ms, action }) => ({ t_ms, action }));
      },
      /number 2 of 5/,
    ],
    [
      "requests without their end",
      "stale-search",
      (r) => {
        r.network = r.network.map((n) => ({ ...n, end_ms: undefined }));
      },
      /overtaken/,
    ],
    [
      "an overtaken request without its end",
      "stale-search",
      (r) => {
        r.network = r.network.map((n, i) => ({ ...n, end_ms: i < 2 ? undefined : 250 + i }));
      },
      /overtaken/,
    ],
    [
      "requests that ended in order",
      "stale-search",
      (r) => {
        r.network = r.network.map((n) => ({ ...n, end_ms: n.start_ms + 5 }));
      },
      /overtaken/,
    ],
    [
      "a missing action",
      "drag-to-end",
      (r) => {
        r.steps = [];
      },
      /no step for: drag/,
    ],
    [
      "one refund instead of two",
      "double-refund",
      (r) => {
        r.network.pop();
      },
      /expected 2, found 1/,
    ],
    [
      "a request with another status",
      "apostrophe-name",
      (r) => {
        r.network[0]!.status = 200;
      },
      /found 0/,
    ],
    [
      "a missing error",
      "endless-export",
      (r) => {
        r.logs = [];
      },
      /no SyntaxError/,
    ],
    [
      "a missing time zone",
      "day-early",
      (r) => {
        r.report.environment.timezone = "UTC";
      },
      /wrong timezone/,
    ],
    [
      "the wrong window size",
      "covered-save",
      (r) => {
        r.report.environment.viewport = [1280, 800];
      },
      /wrong viewport/,
    ],
    [
      "a changed title",
      "day-early",
      (r) => {
        r.report.untrusted.qa.title = "Bug";
      },
      /title/,
    ],
    [
      "a silent gap inside a frame",
      "valid-card-refused",
      (r) => {
        r.steps = [];
      },
      /no step for/,
    ],
  ];
  for (const [name, id, change, message] of incomplete) {
    test(`rejects ${name}`, () =>
      assert.match(lacks(sample(id, change), bug(id)).join("\n"), message));
  }

  test("accepts a gap inside a frame when the report admits it", () => {
    const report = sample("valid-card-refused", (r) => {
      r.steps = [];
      r.report.missing.push({ what: "frames", why: "never_collected" });
    });
    assert.deepEqual(lacks(report, bug("valid-card-refused")), []);
  });
});

describe("leaks", () => {
  const forms: Record<string, string> = {
    "a password": account.password,
    "an email in other capitals": account.email.toUpperCase(),
    "a token inside a sentence": `signed in with ${accessToken}`,
    "a note in an address": `/orders?note=${encodeURIComponent(noteText)}`,
    "a note in a form address": `/orders?note=${noteText.replaceAll(" ", "+")}`,
    "a card number without spaces": cardNumber.replaceAll(" ", ""),
    "a card number with dashes": cardNumber.replaceAll(" ", "-"),
    "a token without its signature": accessToken.split(".").slice(0, 2).join("."),
    "a password that was cut off": account.password.slice(0, -1),
    "a note that was encoded twice": encodeURIComponent(encodeURIComponent(noteText)),
    "a password in base64": Buffer.from(account.password).toString("base64"),
  };
  for (const [name, text] of Object.entries(forms)) {
    test(`finds ${name}`, () =>
      assert.equal(leaks(JSON.stringify({ text }), plantedSecrets).length, 1));
  }
  test("stays quiet about a masked report", () => {
    assert.deepEqual(leaks(JSON.stringify(sample("stale-search")), plantedSecrets), []);
  });
});
