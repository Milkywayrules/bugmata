import { z } from "zod";
import { cutText, maskAddress, MASKED, STACK_LIMIT, TEXT_LIMIT, visibleText } from "./text.ts";

export const CAPTURE_SCHEMA = "usetarsee.capture.v1";

/** The most entries of one kind in a capture. The extension drops the oldest first. */
export const MAX_ENTRIES = 5000;
export const MAX_SCREENSHOTS = 10;
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

// The extension already cleans and cuts text. The server does it again, because
// it cannot trust that a request really came from the extension.
export const capturedText = (limit = TEXT_LIMIT) =>
  z
    .string()
    .max(limit * 20)
    .transform((text) => cutText(visibleText(text), limit).text);

/** What a person or an AI writes. Too long is an error, because a cut would lose their words. */
export const writtenText = (limit: number) =>
  z
    .string()
    .max(limit)
    .transform((text) => visibleText(text).trim())
    .pipe(z.string().min(1));

// The mask can make a short value longer, so the limit counts before it.
const address = capturedText(2000).transform(maskAddress);

const milliseconds = z
  .int()
  .min(0)
  .max(24 * 60 * 60 * 1000);
const count = z.int().min(0).max(1_000_000);
const token = (pattern: RegExp) => z.string().max(64).regex(pattern);

export const stepActionSchema = z
  .enum([
    "navigate",
    "click",
    "type",
    "select",
    "check",
    "key",
    "scroll",
    "drag",
    "upload",
    "new_tab",
    "paused",
  ])
  .meta({
    id: "StepAction",
    description:
      "`new_tab`: the page opened a tab that is not recorded. `paused`: the tab was on a site that QA had not allowed, until `until_ms`, or until the end when that is missing",
  });

/**
 * Keys that type nothing, by their name in `KeyboardEvent.key`, and Tab together
 * with Shift. Never add a letter, a digit, a sign or the space bar: together they spell what was typed.
 */
export const STEP_KEYS = [
  "Enter",
  "Tab",
  "Shift+Tab",
  "Escape",
  "Backspace",
  "Delete",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "F1",
  "F2",
  "F3",
  "F4",
  "F5",
  "F6",
  "F7",
  "F8",
  "F9",
  "F10",
  "F11",
  "F12",
] as const;

/** Someone who knows the page can count these keys and work out a hidden choice. */
const MOVES_CHOICE: ReadonlySet<string | undefined> = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
const HAS_CHOICE: ReadonlySet<string | undefined> = new Set([
  "combobox",
  "listbox",
  "option",
  "slider",
  "spinbutton",
]);

/** Only a second guard. The extension must not make these steps at all: see docs/decisions/. */
function hideChoice(step: Step): Step {
  const { key, keystrokes: _count, ...rest } = step;
  if (step.action === "select") return rest;
  // The extension also leaves out the number of presses where even that is a secret.
  if (step.action === "type" && (HAS_CHOICE.has(step.role) || !step.keystrokes)) {
    const { left_empty: _empty, ...typed } = step;
    return typed;
  }
  if (step.action !== "key" || !HAS_CHOICE.has(step.role)) return step;
  return key === undefined || MOVES_CHOICE.has(key) ? rest : { ...rest, key };
}

export const stepSchema = z
  .object({
    t_ms: milliseconds.describe("Time since the capture started"),
    until_ms: milliseconds
      .optional()
      .describe("End of an action that took a while, such as typing"),
    action: stepActionSchema,
    role: capturedText(64).optional().describe("Accessible role, such as button"),
    name: capturedText()
      .optional()
      .describe("Accessible name, masked by the same rules as page text"),
    name_removed: z
      .literal(true)
      .optional()
      .describe("QA hid the name of this element before the upload, and kept the step"),
    nth: z.int().min(1).optional().describe("Which of several equal elements, starting at 1"),
    of: z.int().min(1).optional().describe("How many equal elements there were"),
    at: z.tuple([z.int(), z.int()]).optional().describe("Position in the viewport"),
    value: z
      .literal(MASKED)
      .optional()
      .describe("Says that something was typed or chosen, never what"),
    chosen: capturedText(200)
      .optional()
      .describe(
        "The option chosen in a select step, in place of `value`. Only there when QA revealed it on the check screen",
      ),
    key: z
      .enum(STEP_KEYS)
      .optional()
      .describe(
        "The key of a key step. Missing for a key that types something, in a password field, and in a control with a hidden choice",
      ),
    checked: z.boolean().optional().describe("State of a box or switch after a check step"),
    keystrokes: count.optional(),
    left_empty: z
      .literal(true)
      .optional()
      .describe(
        "The person left the field empty at the end of this type step. Never there for a password, code or card field, a control with a hidden choice, or a text field that says it has suggestions or a calendar, so a missing mark does not say that text was left. Dropped when the step has no `keystrokes`",
      ),
    url: address.optional().describe("Where a navigate step went, with masked parameters"),
  })
  .meta({ id: "Step" });
export type Step = z.output<typeof stepSchema>;

/**
 * The only headers in a report. Never add one that can carry a sign-in, such as
 * `authorization`, `cookie`, `set-cookie` or an API key.
 */
export const ALLOWED_HEADERS: ReadonlySet<string> = new Set([
  "accept",
  "access-control-allow-credentials",
  "access-control-allow-headers",
  "access-control-allow-methods",
  "access-control-allow-origin",
  "access-control-request-headers",
  "access-control-request-method",
  "age",
  "cache-control",
  "content-encoding",
  "content-length",
  "content-type",
  "location",
  "origin",
  "retry-after",
  "vary",
]);
const ADDRESS_HEADERS = new Set(["location", "origin"]);

/** Drops every header that is not allowed, and says how many. */
export function cleanHeaders(headers: Record<string, string>) {
  const kept = Object.entries(headers).filter(([name]) => ALLOWED_HEADERS.has(name));
  return {
    headers: Object.fromEntries(
      kept.map(([name, value]) => [name, ADDRESS_HEADERS.has(name) ? maskAddress(value) : value]),
    ),
    dropped: Object.keys(headers).length - kept.length,
  };
}

export const requestSchema = z
  .object({
    id: z.int().min(1),
    start_ms: milliseconds,
    end_ms: milliseconds.optional().describe("Missing when the request never finished"),
    method: token(/^[\w!#$%&'*+.^`|~-]+$/).describe("As the page wrote it, so it can be lowercase"),
    url: address,
    status: z.int().min(0).max(999).optional(),
    error: capturedText().optional().describe("Set when the browser could not finish the request"),
    request_headers: z.record(token(/^[a-z0-9-]+$/), capturedText()).optional(),
    response_headers: z.record(token(/^[a-z0-9-]+$/), capturedText()).optional(),
  })
  .meta({ id: "NetworkRequest" });
export type NetworkRequest = z.output<typeof requestSchema>;

export const logSchema = z
  .object({
    t_ms: milliseconds,
    kind: z.enum(["log", "info", "warn", "error", "exception"]),
    text: capturedText(),
    stack: capturedText(STACK_LIMIT).optional(),
    truncated: z.boolean().default(false).describe("The text or stack was longer"),
  })
  .meta({ id: "LogEntry" });
// Marks an entry that the server has to cut. The cast keeps the type of the input,
// which `preprocess` would lose.
const uploadedLogSchema = z.preprocess((entry) => {
  const { text, stack } = (entry ?? {}) as { text?: unknown; stack?: unknown };
  const tooLong =
    (typeof text === "string" && text.length > TEXT_LIMIT) ||
    (typeof stack === "string" && stack.length > STACK_LIMIT);
  return tooLong ? { ...(entry as object), truncated: true } : entry;
}, logSchema) as unknown as typeof logSchema;
export type LogEntry = z.output<typeof logSchema>;

// This part of a report is not marked as text from outside, so it must not have
// room for a sentence. The extension must send a browser that is not here as
// "Chromium" or "Firefox", leave out an `os` that is not here, and cut a version
// to its numbers.
const VERSION = String.raw`\d{1,5}(\.\d{1,6}){0,3}`;
const BROWSERS = "Chrome|Chromium|Edge|Firefox|Brave|Opera|Vivaldi";
const SYSTEMS = "Windows|macOS|Linux|ChromeOS|Android";

/** Language, script and region. The rest of a tag is cut, because words would fit there. */
const knownLanguage = (tag: string) =>
  /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?(?=-|$)/.exec(tag)?.[0] ?? "und";

/** A browser can know a newer time zone than the server, so this never refuses a report. */
const knownTimezone = (name: string) => {
  try {
    Intl.DateTimeFormat("en", { timeZone: name });
    return name;
  } catch {
    return "Etc/Unknown";
  }
};

export const environmentSchema = z
  .object({
    browser: token(new RegExp(`^(${BROWSERS}) ${VERSION}$`)).describe("Such as Chrome 149"),
    os: token(new RegExp(`^(${SYSTEMS})( ${VERSION})?$`))
      .optional()
      .describe("Such as Windows or macOS 15.2"),
    viewport: z
      .tuple([z.int().min(0), z.int().min(0)])
      .describe("Width and height when Start is pressed"),
    device_pixel_ratio: z.number().positive().max(20),
    timezone: z
      .string()
      .max(64)
      .transform(knownTimezone)
      .describe("Such as Asia/Jakarta. A name that we do not know becomes Etc/Unknown"),
    language: z
      .string()
      .max(64)
      .transform(knownLanguage)
      .describe("Such as en-US. Anything else becomes und, which means undetermined"),
  })
  .meta({ id: "Environment" });

export const redactionsSchema = z
  .object({ headers: count, inputs: count, urls: count, secrets_in_text: count })
  .meta({ id: "Redactions" });

/** What QA took out on the check screen. Only the kind and the number, never the content. */
export const removedSchema = z
  .object({
    steps: count.default(0),
    requests: count.default(0),
    logs: count.default(0),
    screenshots: count.default(0),
    video: z.boolean().default(false),
    sound: z.boolean().default(false),
  })
  .meta({ id: "Removed" });

export const notCapturedSchema = z
  .enum([
    "request_bodies",
    "typed_values",
    "url_parameters",
    "page_text",
    "worker_requests",
    "frames",
    "steps",
    "network",
    "logs",
    "screenshot",
    "video",
    "microphone",
    "page_sound",
    "older_entries",
  ])
  .meta({ id: "NotCaptured" });

export const newAssetSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("screenshot"),
      media_type: z.enum(["image/png", "image/webp"]),
      bytes: z.int().min(1).max(MAX_SCREENSHOT_BYTES),
      taken_ms: milliseconds,
    }),
    z.object({
      kind: z.literal("video"),
      media_type: z.enum(["video/webm", "video/mp4"]),
      bytes: z.int().min(1).max(MAX_VIDEO_BYTES),
      started_ms: milliseconds,
      duration_ms: milliseconds,
      surface: z.enum(["tab", "window", "screen"]),
      microphone: z.boolean(),
      page_sound: z.boolean(),
    }),
  ])
  .meta({ id: "NewAsset" });
export type NewAsset = z.output<typeof newAssetSchema>;

/** The most files that can stand in for one capture. */
export const MAX_FILES = 10;

/** An image or video that did not come from our extension, such as one that an AI made. */
export const newFileSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("screenshot"),
      media_type: z.enum(["image/png", "image/webp", "image/jpeg"]),
      bytes: z.int().min(1).max(MAX_SCREENSHOT_BYTES),
    }),
    z.object({
      kind: z.literal("video"),
      media_type: z.enum(["video/webm", "video/mp4"]),
      bytes: z.int().min(1).max(MAX_VIDEO_BYTES),
    }),
  ])
  .meta({ id: "NewFile" });

/** Every type of file that we store. Others, such as SVG and HTML, can carry scripts. */
export type MediaType = NewAsset["media_type"] | z.output<typeof newFileSchema>["media_type"];

/**
 * The type of a file by its first bytes, or undefined when it is not one that we
 * store. It needs about 64 bytes.
 */
export function mediaTypeOf(start: Uint8Array): MediaType | undefined {
  const text = String.fromCharCode(...start.subarray(0, 64));
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("RIFF") && text.startsWith("WEBP", 8)) return "image/webp";
  if (text.startsWith("ftyp", 4)) return "video/mp4";
  if (text.startsWith("\x1a\x45\xdf\xa3") && text.includes("webm")) return "video/webm";
  return undefined;
}

/** The lists that only a recording has. */
export const SECTIONS = ["steps", "network", "logs"] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * What the extension uploads. Everything is masked before it gets here, and
 * every time counts from the same start.
 */
export const captureSchema = z
  .object({
    schema: z.literal(CAPTURE_SCHEMA),
    kind: z
      .enum(["recording", "screenshot"])
      .describe("From Start to Stop, or only a picture of a bug that has already happened"),
    client_id: z.uuid().describe("Made by the extension. Sending the same capture twice is safe"),
    extension_version: token(/^\d+(\.\d+){0,3}$/),
    captured_at: z.iso.datetime(),
    duration_ms: milliseconds,
    page: z.object({
      url: address,
      title: capturedText().default(""),
      missing_frames: z
        .array(capturedText(300).transform(maskAddress))
        .max(50)
        .default([])
        .describe("Sites of the frames that were not captured"),
    }),
    environment: environmentSchema,
    not_captured: z.array(notCapturedSchema).max(30),
    redactions: redactionsSchema,
    removed: removedSchema.prefault({}),
    steps: z.array(stepSchema).max(MAX_ENTRIES).nullable().describe("null: not recorded"),
    network: z.array(requestSchema).max(MAX_ENTRIES).nullable().describe("null: not recorded"),
    logs: z.array(uploadedLogSchema).max(MAX_ENTRIES).nullable().describe("null: not recorded"),
    assets: z.array(newAssetSchema).max(MAX_SCREENSHOTS + 1),
  })
  .superRefine((capture, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });
    const screenshots = capture.assets.filter((asset) => asset.kind === "screenshot").length;
    const videos = capture.assets.length - screenshots;
    if (screenshots > MAX_SCREENSHOTS) refuse("assets", "Too many screenshots");
    if (videos > 1) refuse("assets", "Only one video");

    // An empty list says "nothing happened", and null says "we did not look".
    for (const name of SECTIONS) {
      if (capture.kind === "recording" && capture[name] === null) {
        refuse(name, "A recording needs this list, even when it is empty");
      }
      if (capture.kind === "screenshot" && capture[name] !== null) {
        refuse(name, "Must be null, because a screenshot records nothing else");
      }
    }
    if (capture.kind === "screenshot") {
      if (screenshots === 0) refuse("assets", "Needs a screenshot");
      if (videos > 0) refuse("assets", "A screenshot has no video");
    } else if (capture.assets.length === 0 && capture.steps?.length === 0) {
      refuse("steps", "Needs a step, a screenshot or a video");
    }
    if (capture.steps?.some((step) => step.name_removed && step.name !== undefined)) {
      refuse("steps", "A step cannot have a name that QA removed");
    }
    for (const { action, chosen, key, left_empty, value } of capture.steps ?? []) {
      if (chosen !== undefined && (action !== "select" || value !== undefined)) {
        refuse("steps", "Only a select step can have a chosen option, and then no masked value");
      }
      if (chosen === "" || chosen === MASKED) {
        refuse("steps", "Send a masked value when there is no chosen option to show");
      }
      if (key !== undefined && action !== "key") refuse("steps", "Only a key step can have a key");
      if (left_empty && action !== "type") {
        refuse("steps", "Only a type step can leave a field empty");
      }
    }
  })
  .overwrite((capture) => {
    let dropped = 0;
    const clean = (headers: Record<string, string> | undefined) => {
      if (!headers) return undefined;
      const result = cleanHeaders(headers);
      dropped += result.dropped;
      return result.headers;
    };
    const network =
      capture.network?.map((request) => ({
        ...request,
        ...(request.request_headers && { request_headers: clean(request.request_headers) }),
        ...(request.response_headers && { response_headers: clean(request.response_headers) }),
      })) ?? null;
    const redactions = {
      ...capture.redactions,
      headers: Math.min(capture.redactions.headers + dropped, 1_000_000),
    };
    const steps = capture.steps?.map(hideChoice) ?? null;
    return { ...capture, steps, network, redactions };
  })
  .meta({ id: "Capture" });
export type Capture = z.output<typeof captureSchema>;
export type CaptureInput = z.input<typeof captureSchema>;
