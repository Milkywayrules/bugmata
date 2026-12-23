import { z } from "zod";
import { cutText, MASKED, STACK_LIMIT, TEXT_LIMIT, visibleText } from "./text.ts";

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

const milliseconds = z
  .int()
  .min(0)
  .max(24 * 60 * 60 * 1000);
const count = z.int().min(0).max(1_000_000);
const token = (pattern: RegExp) => z.string().max(64).regex(pattern);

export const stepActionSchema = z
  .enum(["navigate", "click", "type", "select", "check", "key", "scroll", "drag", "upload"])
  .meta({ id: "StepAction" });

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
    nth: z.int().min(1).optional().describe("Which of several equal elements, starting at 1"),
    of: z.int().min(1).optional().describe("How many equal elements there were"),
    at: z.tuple([z.int(), z.int()]).optional().describe("Position in the viewport"),
    value: z
      .literal(MASKED)
      .optional()
      .describe("Says that something was typed or chosen, never what"),
    checked: z.boolean().optional().describe("State of a box or switch after a check step"),
    keystrokes: count.optional(),
    url: capturedText(2000)
      .optional()
      .describe("Where a navigate step went, with masked parameters"),
  })
  .meta({ id: "Step" });
export type Step = z.output<typeof stepSchema>;

export const requestSchema = z
  .object({
    id: z.int().min(1),
    start_ms: milliseconds,
    end_ms: milliseconds.optional().describe("Missing when the request never finished"),
    method: token(/^[A-Z]+$/),
    url: capturedText(2000),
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
    truncated: z.boolean().default(false),
  })
  .meta({ id: "LogEntry" });
export type LogEntry = z.output<typeof logSchema>;

export const environmentSchema = z
  .object({
    browser: token(/^[\w .-]+$/).describe("Such as Chrome 149"),
    os: token(/^[\w .-]+$/).optional(),
    viewport: z
      .tuple([z.int().min(0), z.int().min(0)])
      .describe("Width and height when Start is pressed"),
    device_pixel_ratio: z.number().positive().max(20),
    timezone: token(/^[\w+/-]+$/),
    language: token(/^[A-Za-z0-9-]+$/),
  })
  .meta({ id: "Environment" });

export const redactionsSchema = z
  .object({ headers: count, inputs: count, urls: count, secrets_in_text: count })
  .meta({ id: "Redactions" });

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

/**
 * What the extension uploads. Everything is masked before it gets here, and
 * every time counts from the same start.
 */
export const captureSchema = z
  .object({
    schema: z.literal(CAPTURE_SCHEMA),
    client_id: z.uuid().describe("Made by the extension. Sending the same capture twice is safe"),
    extension_version: token(/^\d+(\.\d+){0,3}$/),
    captured_at: z.iso.datetime(),
    duration_ms: milliseconds,
    page: z.object({ url: capturedText(2000), title: capturedText().default("") }),
    environment: environmentSchema,
    not_captured: z.array(notCapturedSchema).max(20),
    redactions: redactionsSchema,
    steps: z.array(stepSchema).max(MAX_ENTRIES),
    network: z.array(requestSchema).max(MAX_ENTRIES),
    logs: z.array(logSchema).max(MAX_ENTRIES),
    assets: z.array(newAssetSchema).max(MAX_SCREENSHOTS + 1),
  })
  .superRefine((capture, context) => {
    const screenshots = capture.assets.filter((asset) => asset.kind === "screenshot").length;
    if (screenshots === 0 && capture.steps.length === 0) {
      context.addIssue({ code: "custom", path: ["steps"], message: "Needs a screenshot or steps" });
    }
    if (screenshots > MAX_SCREENSHOTS) {
      context.addIssue({ code: "custom", path: ["assets"], message: "Too many screenshots" });
    }
    if (capture.assets.length - screenshots > 1) {
      context.addIssue({ code: "custom", path: ["assets"], message: "Only one video" });
    }
  })
  .meta({ id: "Capture" });
export type Capture = z.output<typeof captureSchema>;
export type CaptureInput = z.input<typeof captureSchema>;
