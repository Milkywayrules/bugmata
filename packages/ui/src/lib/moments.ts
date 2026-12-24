import { MASKED, type LogEntry, type NetworkRequest, type Step } from "@usetarsee/contract";

/** One line in the event list, from any part of a capture. */
export interface Moment {
  key: string;
  atMs: number;
  kind: "step" | "request" | "log";
  text: string;
  /** The browser or the server says that this went wrong. */
  failed: boolean;
}

/** A time in a capture, such as 0:05 or 1:02:09. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map((part, at) => (at ? String(part).padStart(2, "0") : part)).join(":");
}

const quoted = ({ name, role, name_removed }: Step) => {
  if (name_removed) return `${role ? `a ${role}` : "something"} whose name QA hid`;
  if (!name) return role ? `a ${role} without a name` : "something without a name";
  return `"${name}"`;
};

/** What a person did, in words. Names come from the recorded page, so show them only as text. */
export function describeStep(step: Step): string {
  const target = quoted(step);
  switch (step.action) {
    case "navigate":
      return `Opened ${step.url ?? "a page"}`;
    case "click":
      return `Clicked ${target}`;
    case "type":
      return `Typed in ${target}${step.left_empty ? " and left it empty" : ""}`;
    case "select":
      return `Chose ${step.chosen === undefined ? "an option" : `"${step.chosen}"`} in ${target}`;
    case "check":
      return `${step.checked === false ? "Unchecked" : "Checked"} ${target}`;
    case "key":
      return `Pressed ${step.key ?? "a key"}${step.name || step.role ? ` in ${target}` : ""}`;
    case "scroll":
      return "Scrolled";
    case "drag":
      return `Dragged ${target}`;
    case "upload":
      return `Added a file to ${target}`;
    case "new_tab":
      return "The page opened a tab that is not recorded";
    case "paused":
      return "Recording paused on a site that is not allowed";
  }
}

export const requestFailed = (request: NetworkRequest) =>
  request.error !== undefined || (request.status ?? 0) >= 400;

export function describeRequest(request: NetworkRequest): string {
  const outcome = request.error
    ? `failed: ${request.error}`
    : request.status
      ? `returned ${request.status}`
      : "got no answer";
  return `${request.method} ${request.url} ${outcome}`;
}

interface Lists {
  steps: readonly Step[] | null;
  network: readonly NetworkRequest[] | null;
  logs: readonly Pick<LogEntry, "t_ms" | "kind" | "text">[] | null;
}

/** Puts clicks, requests and console messages on one clock. */
export function momentsOf({ steps, network, logs }: Lists): Moment[] {
  return [
    ...(steps ?? []).map((step, at) => ({
      key: `step-${at}`,
      atMs: step.t_ms,
      kind: "step" as const,
      text: describeStep(step),
      failed: false,
    })),
    ...(network ?? []).map((request) => ({
      key: `request-${request.id}`,
      // A failure is known when the answer arrives, not when the request starts.
      atMs: requestFailed(request) ? (request.end_ms ?? request.start_ms) : request.start_ms,
      kind: "request" as const,
      text: describeRequest(request),
      failed: requestFailed(request),
    })),
    ...(logs ?? []).map((entry, at) => ({
      key: `log-${at}`,
      atMs: entry.t_ms,
      kind: "log" as const,
      text: entry.text,
      failed: entry.kind === "error" || entry.kind === "exception",
    })),
  ].toSorted((a, b) => a.atMs - b.atMs);
}

/** The moment that a time belongs to: the last one that has started. */
export function momentAt(moments: readonly Moment[], ms: number): Moment | undefined {
  return moments.findLast((moment) => moment.atMs <= ms) ?? moments[0];
}

/** The names that QA has to look at, because no filter can tell a person's name from a label. */
export function namesIn(steps: readonly Step[] | null): { at: number; step: Step }[] {
  return (steps ?? []).flatMap((step, at) =>
    step.name && step.name !== MASKED ? [{ at, step }] : [],
  );
}

/** Marks closer than this share of the line cover each other anyway. */
const MARK_PLACES = 200;

/**
 * The moments worth a mark on a line that ends at `endMs`: at each place, the
 * first one and the first one that failed. A recording can have thousands.
 */
export function marksOf(moments: readonly Moment[], endMs: number): Moment[] {
  const taken = new Set<string>();
  return moments.filter(({ atMs, failed }) => {
    const place = `${Math.floor(Math.min(1, atMs / endMs) * MARK_PLACES)} ${failed}`;
    return !taken.has(place) && taken.add(place);
  });
}
