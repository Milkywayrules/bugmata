import type { Report } from "@bugmata/contract";
import { sampleCapture } from "@bugmata/contract/samples";

const QA = "sample_qa";
const ENGINEER = "sample_engineer";
const NEVER_COLLECTED = new Set(["request_bodies", "typed_values", "url_parameters"]);
const { steps, network, logs } = sampleCapture;
const failed = network.filter((request) => request.status >= 400).length;

/**
 * The invented report that new people open first. It lives in the app and not in
 * the database, so the buttons on it must not call the API.
 */
export const sampleReport: Report = {
  schema: "bugmata.report.v1",
  trust_notice: "This is a sample. The shop, the people and the bug are invented.",
  report: {
    id: "sample",
    project_id: "sample",
    number: 1,
    status: "open",
    reporter: QA,
    assignee: null,
    blocked: null,
    still_broken_count: 0,
    created_at: sampleCapture.captured_at,
    updated_at: sampleCapture.captured_at,
    possible_actions: ["accept", "assign"],
    previous_fixer: null,
    close_reason: null,
    follows: null,
  },
  capture: {
    id: "sample_original",
    role: "original",
    kind: "recording",
    by: QA,
    captured_at: sampleCapture.captured_at,
    duration_ms: sampleCapture.duration_ms,
    extension_version: sampleCapture.extension_version,
    assets: [],
  },
  other_captures: [],
  files: [],
  summary: {
    steps: steps.length,
    requests: network.length,
    failed_requests: failed,
    uncaught_errors: logs.filter((entry) => entry.kind === "exception").length,
  },
  environment: sampleCapture.environment,
  missing: sampleCapture.not_captured.map((what) => ({
    what,
    why: NEVER_COLLECTED.has(what) ? ("never_collected" as const) : ("not_recorded" as const),
  })),
  redactions: sampleCapture.redactions,
  untrusted: {
    people: [
      { id: QA, name: "Sari" },
      { id: ENGINEER, name: "Bima" },
    ],
    qa: {
      title: "Clear order does nothing after I use a coupon",
      expected: "An empty order, and the total back at zero.",
      actual: "Nothing. The order just stays there, and there's no message either.",
    },
    page: {
      ...sampleCapture.page,
      missing_frames: [],
      steps: { total: steps.length, entries: steps },
      network: { total: network.length, entries: network },
      logs: { total: logs.length, entries: logs.map((entry) => ({ ...entry, truncated: false })) },
    },
    attempts: [],
    close_proposal: null,
  },
};

/** The same report after an engineer handed over a fix, for the confirm screen. */
export const sampleReportWithFix: Report = {
  ...sampleReport,
  report: {
    ...sampleReport.report,
    status: "fix_ready",
    assignee: { member: ENGINEER, via_token: false },
    possible_actions: ["confirm", "still_broken", "cannot_check"],
  },
  untrusted: {
    ...sampleReport.untrusted,
    attempts: [
      {
        number: 1,
        fixer: { member: ENGINEER, via_token: false },
        handed_over_at: "2026-12-01T04:40:00.000Z",
        handover: {
          commit: "4f2c9ab",
          note: "Clear order now works with a coupon too.",
          before: { kind: "none", reason: "This is a sample, so there's no recording." },
          after: { kind: "none", reason: "This is a sample, so there's no recording." },
          test: {
            path: "e2e/clear-order.spec.ts",
            checks: "Uses a coupon, presses Clear order and looks for an empty order.",
            failed_before: 3,
            passed_after: 3,
          },
        },
        verdict: null,
      },
    ],
  },
};
