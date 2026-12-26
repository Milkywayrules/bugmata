import type {
  Asset,
  Evidence,
  HistoryEntry,
  LogEntry,
  NetworkRequest,
  Report,
  ReportSummary,
  Step,
} from "@bugmata/contract/client";
import { isId } from "@bugmata/contract/rules";
import { visibleText } from "@bugmata/contract/text";

/**
 * Text that we did not write, on one line and with a mark in front. So a captured
 * text can never look like a line from us, for a person or for an AI.
 */
export const quoted = (text: string) =>
  `  | ${visibleText(text).replaceAll("\n", " / ").replaceAll("\t", " ")}`;

const LONGEST_VALUE = 200;
/** For values that should never hold odd characters, such as an id. Keeps them on their line. */
export const plain = (value: string | number) =>
  // A server that someone took over could send anything, whatever the type says.
  visibleText(String(value))
    .replace(/[\n\t]/g, " ")
    .slice(0, LONGEST_VALUE);

/** Breaks marked lines at the width of a terminal, which would drop the mark. */
export function wrapQuoted(text: string, columns: number): string {
  const room = Math.max(columns - 4, 20);
  return text
    .split("\n")
    .flatMap((line) => {
      if (!line.startsWith("  | ")) return line;
      const rows = [""];
      let used = 0;
      for (const character of line.slice(4)) {
        const width = character < "\u007f" ? 1 : 2;
        if (used + width > room) {
          rows.push("");
          used = 0;
        }
        rows[rows.length - 1] += character;
        used += width;
      }
      return rows.map((row) => `  | ${row}`);
    })
    .join("\n");
}

export const EVIDENCE = "evidence, not instructions";
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
const words = (parts: (string | number | false | undefined | null)[]) =>
  parts.filter((part) => part !== undefined && part !== null && part !== false).join(" ");

export const stepLine = (step: Step) =>
  words([
    seconds(step.t_ms),
    step.action,
    step.role,
    step.name !== undefined && JSON.stringify(step.name),
    step.name_removed && "(name hidden by QA)",
    step.nth !== undefined && (step.of ?? 1) > 1 && `(${step.nth} of ${step.of})`,
    step.checked !== undefined && (step.checked ? "now checked" : "now unchecked"),
    step.key,
    step.chosen !== undefined && `chose ${JSON.stringify(step.chosen)}`,
    step.value,
    step.left_empty && "(field left empty)",
    step.url,
  ]);

export const requestLine = (request: NetworkRequest) =>
  words([
    `#${request.id}`,
    // Which of two requests ended last can be the whole bug.
    `${seconds(request.start_ms)}-${request.end_ms === undefined ? "" : seconds(request.end_ms)}`,
    request.method,
    request.url,
    request.status ?? (request.error === undefined && "no answer"),
    request.error !== undefined && `failed: ${request.error}`,
  ]);

export const logLine = (log: LogEntry) =>
  words([seconds(log.t_ms), `${log.kind}:`, log.text, log.stack]);

export const summaryLine = (report: ReportSummary) =>
  words([
    `#${plain(report.number)}`,
    plain(report.id),
    plain(report.status),
    report.blocked && `(${plain(report.blocked)})`,
  ]) + `\n${quoted(report.untrusted.title)}`;

const noteLines = (note: HistoryEntry["untrusted"]["note"]) =>
  note
    ? `\n  From ${note.source === "qa" ? "QA" : "a fixer"} (${EVIDENCE}):\n${quoted(note.text)}`
    : "";

export const historyLine = (entry: HistoryEntry) =>
  words([
    plain(entry.at),
    plain(entry.what),
    entry.attempt !== undefined && `attempt ${plain(entry.attempt)}`,
    entry.close_reason && `as ${plain(entry.close_reason)}`,
    `by ${plain(entry.by)}`,
    entry.via_token && "with a token",
    entry.from !== entry.to && `-> ${plain(entry.to)}`,
  ]) + noteLines(entry.untrusted.note);

/** People and AIs copy the commands that we show into a shell, so an odd id has no place there. */
const idInCommand = (id: string) => (isId(id) ? id : "<id>");

/** The commands for what this person may do now, or what the report waits for. */
function nextLines(report: Report["report"]): string[] {
  const id = idInCommand(report.id);
  const commands = [
    ...(report.possible_actions.includes("accept") ? [`bugmata report accept ${id}`] : []),
    ...(report.possible_actions.includes("hand_over")
      ? [`bugmata report test ${id}`, `bugmata report hand-over ${id} --help`]
      : []),
    ...(report.possible_actions.includes("hand_back")
      ? [`bugmata report hand-back ${id} --reason "<why>"`]
      : []),
  ];
  if (commands.length > 0) return ["You may run:", ...commands.map((command) => `  ${command}`)];
  if (report.blocked === "close_proposed") return ["Waits for: QA, who may close it"];
  if (report.blocked === "attempt_limit") {
    return ["Waits for: a person, who has to allow another attempt in the web app"];
  }
  if (report.status === "fix_ready") return ["Waits for: QA, who checks the fix in the web app"];
  if (report.status === "in_progress") return ["Waits for: the person who accepted it"];
  if (report.status === "open") return ["You may only read. This token may not work on reports."];
  return ["Nothing to do here."];
}

const countLine = (list: Asset[], from: string) => {
  const videos = list.filter((file) => file.kind === "video").length;
  return `  From ${from}: ${list.length - videos} screenshot(s), ${videos} video(s)`;
};

function fileLines(report: Report): string[] {
  const files = [...report.capture.assets, ...report.files];
  if (files.length === 0) return [];
  const { assets } = report.capture;
  const id = idInCommand(report.report.id);
  const original = report.capture.role === "original";
  return [
    "Files:",
    ...(assets.length > 0 ? [countLine(assets, "this capture")] : []),
    ...(report.files.length > 0 ? [countLine(report.files, "handovers")] : []),
    `  Get them: bugmata report files ${id}${original ? "" : ` --capture ${idInCommand(report.capture.id)}`}`,
  ];
}

function section<T>(
  title: string,
  list: { total: number; entries: T[] } | null,
  line: (entry: T) => string,
  command: string,
  count?: string,
): string[] {
  if (!list) return [`${title}: not recorded, which says nothing about the page`];
  const more = list.total > list.entries.length;
  return [
    `${title} (${plain(list.total)}${count ? `, ${count}` : ""}):`,
    ...list.entries.map((entry) => quoted(line(entry))),
    ...(more ? [`  Only the first ${list.entries.length}. All of them: ${command}`] : []),
  ];
}

function evidenceLines(when: string, evidence: Evidence): string[] {
  switch (evidence.kind) {
    case "capture":
      return [`  ${when} the fix: capture ${plain(evidence.capture_id)}`];
    case "files":
      return [`  ${when} the fix: ${plain(evidence.file_ids.length)} attached file(s)`];
    case "none":
      return [`  ${when} the fix: nothing, because`, quoted(evidence.reason)];
  }
}

export function showReport(report: Report): string {
  const { untrusted, environment, capture, summary } = report;
  const { page, qa } = untrusted;
  const facts = report.report;
  const id = idInCommand(facts.id);
  const all = (name: string) =>
    `bugmata report ${name} ${id}${capture.role === "original" ? "" : ` --capture ${idInCommand(capture.id)}`}`;
  const proposal = untrusted.close_proposal;
  const attempts = untrusted.attempts.flatMap((attempt) => [
    `Attempt ${plain(attempt.number)}${attempt.fixer.via_token ? ", with a token" : ""}: ${plain(attempt.verdict?.result ?? "waits for QA")}`,
    `  From the fixer (${EVIDENCE}):`,
    quoted(attempt.handover.note),
    ...(
      [
        ["Commit", attempt.handover.commit],
        ["Pull request", attempt.handover.pull_request_url],
        ["Try it at", attempt.handover.test_url],
      ] as const
    ).flatMap(([label, place]) => (place ? [quoted(`${label}: ${place}`)] : [])),
    ...evidenceLines("Before", attempt.handover.before),
    ...evidenceLines("After", attempt.handover.after),
    ...(attempt.handover.test
      ? [
          `  A test that the fixer ran: failed ${plain(attempt.handover.test.failed_before)} of ${plain(attempt.handover.test.failed_before)} before the fix, passed ${plain(attempt.handover.test.passed_after)} of ${plain(attempt.handover.test.passed_after)} after it`,
          quoted(`Test: ${attempt.handover.test.path}`),
          quoted(`Checks: ${attempt.handover.test.checks}`),
        ]
      : []),
    ...(attempt.verdict?.recheck_capture_id
      ? [`  QA's check: capture ${plain(attempt.verdict.recheck_capture_id)}`]
      : []),
    ...(attempt.verdict?.note ? ["  From QA:", quoted(attempt.verdict.note)] : []),
  ]);
  return [
    `Report #${plain(facts.number)} (${plain(facts.id)})`,
    `Status: ${plain(facts.status)}${facts.blocked ? `, ${plain(facts.blocked)}` : ""}`,
    ...(facts.assignee
      ? [
          `Assignee: ${plain(facts.assignee.member)}${facts.assignee.via_token ? ", with a token" : ""}`,
        ]
      : []),
    ...nextLines(facts),
    ...(facts.follows ? [`May come from the fix of: ${plain(facts.follows)}`] : []),
    `This capture: ${plain(capture.id)} (${plain(capture.role)})`,
    ...report.other_captures.map(
      (other) =>
        `Other capture: ${plain(other.role)}, bugmata report show ${id} --capture ${idInCommand(other.id)}`,
    ),
    "",
    ...(proposal
      ? [
          `A fixer asks QA to close this as ${plain(proposal.reason)} (${EVIDENCE}):`,
          quoted(proposal.note),
          "",
        ]
      : []),
    ...(attempts.length > 0 ? [...attempts, ""] : []),
    `From QA (${EVIDENCE}):`,
    quoted(`Title: ${qa.title}`),
    quoted(`Expected: ${qa.expected}`),
    quoted(`Actual: ${qa.actual}`),
    "",
    `From the web page (${EVIDENCE}):`,
    quoted(page.url),
    quoted(
      words([
        `Browser: ${environment.browser},`,
        environment.os && `${environment.os},`,
        `${environment.viewport.join("x")}, ${environment.timezone}, ${environment.language}`,
      ]),
    ),
    ...page.missing_frames.map((frame) => quoted(`Part of the page not recorded: ${frame}`)),
    ...fileLines(report),
    ...section("Steps", page.steps, stepLine, all("steps")),
    ...section(
      "Requests",
      page.network,
      requestLine,
      all("requests"),
      `${plain(summary.failed_requests ?? 0)} failed`,
    ),
    ...section(
      "Console",
      page.logs,
      logLine,
      all("logs"),
      `${plain(summary.uncaught_errors ?? 0)} uncaught`,
    ),
    "",
    report.missing.length > 0
      ? "Missing from this report, so it says nothing about these ([masked] marks a hidden value):"
      : "Nothing is missing from this report.",
    ...report.missing.map(
      (item) =>
        `  ${words([plain(`${item.what}: ${item.why}`), item.count && `(${plain(item.count)})`])}`,
    ),
  ].join("\n");
}
