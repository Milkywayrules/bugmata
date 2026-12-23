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

/** Lists what the report lacks. An empty list means that the report is good. */
export function lacks({ report, steps, network, logs }: FullReport, bug: Bug): string[] {
  const { evidence } = bug;
  const { untrusted } = report;
  const problems: string[] = [];

  if (untrusted.title !== bug.title) problems.push("the title is not what QA typed");
  if (untrusted.expected !== bug.expected) problems.push("expected is not what QA typed");
  if (untrusted.actual !== bug.actual) problems.push("actual is not what QA typed");

  const actions = new Set<string>(steps.map((step) => step.action));
  const absent = evidence.actions.filter((action) => !actions.has(action));
  // Frames may stay out of reach, but then the report has to say so.
  const admitted = evidence.insideFrame && report.not_captured.includes("frames");
  if (absent.length && !admitted) problems.push(`no step for: ${absent.join(", ")}`);

  for (const { method, path, status, times } of evidence.requests ?? []) {
    const seen = network.filter(
      (request) =>
        request.method === method &&
        request.status === status &&
        new URL(request.url, "http://practice.invalid").pathname === path,
    ).length;
    if (seen < times)
      problems.push(`${method} ${path} with status ${status}: expected ${times}, found ${seen}`);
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

/** Lists the planted secrets that appear in the text, also when encoded in a common way. */
export function leaks(text: string, secrets: PlantedSecret[]): string[] {
  const haystack = text.toLowerCase();
  return secrets
    .filter(({ value }) =>
      [
        value,
        value.replaceAll(" ", ""),
        encodeURIComponent(value),
        value.replaceAll(" ", "+"),
        Buffer.from(value).toString("base64").replace(/=+$/, ""),
        Buffer.from(value).toString("base64url"),
      ].some((form) => haystack.includes(form.toLowerCase())),
    )
    .map(({ where }) => `a value from ${where}`);
}
