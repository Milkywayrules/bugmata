import { expect, test } from "bun:test";
import { nextStatus, reportSchema } from "@bugmata/contract";
import { clock, describeStep, momentAt, momentsOf, namesIn } from "./lib/moments.ts";
import { sampleReport, sampleReportWithFix } from "./sample-report.ts";

const { page } = sampleReport.untrusted;
const moments = momentsOf({
  steps: page.steps!.entries,
  network: page.network!.entries,
  logs: page.logs!.entries,
});

test("the sample reports follow the report format", () => {
  for (const report of [sampleReport, sampleReportWithFix]) {
    expect(reportSchema.parse(report)).toEqual(report);
    for (const action of report.report.possible_actions) {
      expect(nextStatus(report.report.status, action)).toBeDefined();
    }
  }
});

test("steps, requests and console messages share one clock", () => {
  expect(moments.map(({ atMs, text, failed }) => [clock(atMs), text, failed])).toEqual([
    ["0:00", "Opened https://shop.example/orders", false],
    ["0:00", "GET /api/orders returned 200", false],
    ["0:01", 'Typed in "Coupon"', false],
    ["0:02", 'Clicked "Apply"', false],
    ["0:02", "POST /api/coupon returned 200", false],
    ["0:05", 'Clicked "Clear order"', false],
    ["0:05", "DELETE /api/orders/current returned 500", true],
    ["0:05", "TypeError: discount is undefined", true],
  ]);
  expect(momentAt(moments, 3000)?.text).toBe("POST /api/coupon returned 200");
  expect(momentsOf({ steps: null, network: null, logs: null })).toEqual([]);
});

test("a long recording shows hours", () => {
  expect(clock(3_729_000)).toBe("1:02:09");
});

test("QA sees every name except the ones that are already masked", () => {
  const steps = [
    { t_ms: 0, action: "click" as const, name: "[masked]" },
    { t_ms: 1, action: "click" as const, name: "Deliver to Rina" },
    { t_ms: 2, action: "scroll" as const },
  ];
  expect(namesIn(steps).map(({ at }) => at)).toEqual([1]);
});

test("a hidden name does not look like an element without one", () => {
  const step = { t_ms: 0, action: "click" as const, role: "button" };
  expect(describeStep(step)).toBe("Clicked a button without a name");
  expect(describeStep({ ...step, name_removed: true })).toBe(
    "Clicked a button (name hidden by QA)",
  );
});

test("says that a field was left empty", () => {
  const step = { t_ms: 0, action: "type" as const, name: "Filter" };
  expect(describeStep({ ...step, left_empty: true })).toBe('Typed in "Filter" and left it empty');
});

test("names a pressed key and a revealed option", () => {
  const key = { t_ms: 0, action: "key" as const };
  expect(describeStep({ ...key, key: "Escape" })).toBe("Pressed Escape");
  expect(describeStep({ ...key, key: "Tab", name: "Coupon" })).toBe('Pressed Tab in "Coupon"');
  expect(describeStep({ ...key, role: "textbox" })).toBe(
    "Pressed a key in a textbox without a name",
  );
  const select = { t_ms: 0, action: "select" as const, name: "Repeat" };
  expect(describeStep(select)).toBe('Chose an option in "Repeat"');
  expect(describeStep({ ...select, chosen: "Month(s)" })).toBe('Chose "Month(s)" in "Repeat"');
});
