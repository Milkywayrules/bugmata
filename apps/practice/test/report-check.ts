/** Decides whether a report about a known bug is good enough, and whether it leaks anything. */
import type { LogEntry, NetworkRequest, Report, Step } from "@usetarsee/contract";
import type { Bug } from "../src/bugs.ts";
import type { PlantedSecret } from "../src/planted-secrets.ts";

/** A report together with its whole lists, because the report itself holds only the first entries. */
export type FullReport = {
  report: Report;
  steps: Step[];
  network: NetworkRequest[];
  logs: LogEntry[];
};

const pathOf = (request: NetworkRequest) =>
  new URL(request.url, "http://practice.invalid").pathname;

/** Lists what the report lacks. An empty list means that the report is good. */
export function lacks({ report, steps, network, logs }: FullReport, bug: Bug): string[] {
  const { evidence } = bug;
  const { untrusted } = report;
  const problems: string[] = [];

  if (untrusted.qa.title !== bug.title) problems.push("the title is not what QA typed");
  if (untrusted.qa.expected !== bug.expected) problems.push("expected is not what QA typed");
  if (untrusted.qa.actual !== bug.actual) problems.push("actual is not what QA typed");

  const actions = new Set<string>(steps.map((step) => step.action));
  const absent = evidence.actions.filter((action) => !actions.has(action));
  // Frames may stay out of reach, but then the report has to say so.
  const admitted = evidence.insideFrame && report.missing.some(({ what }) => what === "frames");
  if (absent.length && !admitted) problems.push(`no step for: ${absent.join(", ")}`);

  for (const { method, path, status, times } of evidence.requests ?? []) {
    const seen = network.filter(
      (request) =>
        request.method === method && request.status === status && pathOf(request) === path,
    ).length;
    if (seen < times)
      problems.push(`${method} ${path} with status ${status}: expected ${times}, found ${seen}`);
  }
  if (evidence.overtaken) {
    const ends = network
      // Without an end, a request shows nothing about who came last.
      .filter((request) => pathOf(request) === evidence.overtaken && request.end_ms !== undefined)
      .toSorted((a, b) => a.start_ms - b.start_ms)
      .map((request) => request.end_ms!);
    if (!ends.some((end, i) => ends.slice(i + 1).some((later) => later < end))) {
      problems.push(`the times do not show that a request to ${evidence.overtaken} was overtaken`);
    }
  }
  if (evidence.pressed) {
    const { nth, of } = evidence.pressed;
    if (!steps.some((step) => step.action === "click" && step.nth === nth && step.of === of)) {
      problems.push(`no click on number ${nth} of ${of} equal elements`);
    }
  }
  if (
    evidence.error &&
    !logs.some((log) => log.kind === "exception" && log.text.includes(evidence.error!))
  ) {
    problems.push(`no ${evidence.error} in the logs`);
  }
  // The reproductions run in Indonesian time and, for the covered button, in a narrow window.
  if (evidence.environment === "timezone" && report.environment.timezone !== "Asia/Jakarta") {
    problems.push(`wrong timezone: ${report.environment.timezone}`);
  }
  if (evidence.environment === "viewport" && report.environment.viewport[0] >= 900) {
    problems.push(`wrong viewport: ${report.environment.viewport.join(" by ")}`);
  }
  return problems;
}

const decode = (text: string) =>
  text.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

/**
 * Lists the planted secrets that appear in the text, also when they are encoded
 * in a common way, written with other separators, or cut off near the end.
 */
export function leaks(text: string, secrets: PlantedSecret[]): string[] {
  const once = decode(text);
  const haystacks = [text, once, decode(once)].map((form) => form.toLowerCase());
  const contains = (value: string) => {
    const start = value.slice(0, Math.ceil(value.length * 0.75)).toLowerCase();
    return haystacks.some((haystack) => haystack.includes(start));
  };
  return secrets
    .filter(({ value }) =>
      [
        value,
        ...["", "+", "-"].map((separator) => value.replaceAll(" ", separator)),
        Buffer.from(value).toString("base64"),
        Buffer.from(value).toString("base64url"),
      ].some(contains),
    )
    .map(({ where }) => `a value from ${where}`);
}
