import { z } from "zod";
import {
  environmentSchema,
  logSchema,
  notCapturedSchema,
  redactionsSchema,
  requestSchema,
  stepSchema,
  writtenText,
} from "./capture.ts";
import {
  MAX_COMMIT,
  MAX_FILES,
  MAX_ID,
  MAX_NOTE,
  MAX_PULL_REQUEST_URL,
  MAX_TEST_LINE,
  MAX_TEST_RUNS,
  MAX_TEST_URL,
  MIN_COMMIT,
  MIN_TEST_RUNS,
} from "./rules.ts";
import { actionNameSchema, blockSchema, reportStatusSchema } from "./status.ts";

export const REPORT_SCHEMA = "bugmata.report.v1";

/** How many steps, requests and log entries the first answer holds. */
export const PREVIEW_ENTRIES = 20;

const timestamp = z.iso.datetime();
/** `nullable()` on a schema with an id would let null into every place that uses it. */
const orNull = <T extends z.ZodType>(schema: T) => z.union([schema, z.null()]);
export const memberIdSchema = z.string().max(MAX_ID).describe("Id of a person in the workspace");
// Also takes localhost and one-word names, which teams use inside a company.
// `normalize` encodes hidden characters. A name before `@` makes a link look like
// it leads somewhere else.
const webAddress = (limit: number) =>
  z
    .url({ protocol: /^https?$/, normalize: true })
    .max(limit)
    .refine((url) => {
      const { username, password } = URL.parse(url) ?? {};
      return !username && !password;
    }, "Leave out the name and password");
const note = writtenText(MAX_NOTE);
/** On one line, so that a second one cannot pass for a line from us. */
const line = (limit: number) =>
  writtenText(limit).refine((text) => !text.includes("\n"), "One line only");
const captureId = z.string().max(MAX_ID);

export const captureRoleSchema = z.enum(["original", "before", "after", "recheck"]).meta({
  id: "CaptureRole",
  description:
    "The bug as QA found it, before the fix, after the fix, and QA's proof that it still breaks",
});
export type CaptureRole = z.output<typeof captureRoleSchema>;

export const textSourceSchema = z
  .enum(["page", "qa", "fixer"])
  .meta({ id: "TextSource", description: "Who a text or file comes from" });

const viaToken = z
  .boolean()
  .describe("Came through the CLI or the extension, so an AI may have done it for this person");

export const closeReasonSchema = z
  .enum(["not_a_bug", "duplicate", "wont_fix"])
  .meta({ id: "CloseReason" });
export type CloseReason = z.output<typeof closeReasonSchema>;

export const assetSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["screenshot", "video"]),
    media_type: z.string(),
    bytes: z.int(),
    by: memberIdSchema,
    source: textSourceSchema.exclude(["page"]),
    state: z.enum(["waiting_for_upload", "ready", "gone"]),
    expires_at: timestamp.describe("When we delete this file. The report itself stays"),
    gone: z
      .object({ since: timestamp, why: z.enum(["expired", "never_arrived", "deleted"]) })
      .optional(),
    start_ms: z.int().optional().describe("Time in the capture. Missing for an attached file"),
    duration_ms: z.int().optional(),
  })
  .meta({ id: "Asset" });

export const captureInfoSchema = z
  .object({
    id: z.string(),
    role: captureRoleSchema,
    kind: z.enum(["recording", "screenshot"]),
    by: memberIdSchema,
    captured_at: timestamp,
    duration_ms: z.int(),
    extension_version: z.string(),
    assets: z.array(assetSchema),
  })
  .meta({ id: "CaptureInfo" });

export const personSchema = z
  .object({ id: memberIdSchema, name: z.string() })
  .meta({ id: "Person" });

export const reportSummarySchema = z
  .object({
    id: z.string(),
    project_id: z.string(),
    number: z.int().describe("Counts up within a project, such as 42"),
    status: reportStatusSchema,
    reporter: memberIdSchema,
    assignee: z
      .object({ member: memberIdSchema, via_token: viaToken })
      .nullable()
      .describe("The person who answers for the fix, even when their AI does the work"),
    blocked: orNull(blockSchema),
    still_broken_count: z
      .int()
      .describe("How many fixes QA has rejected since the report was made or last reopened"),
    created_at: timestamp,
    updated_at: timestamp,
    untrusted: z.object({ title: z.string(), people: z.array(personSchema) }),
  })
  .meta({ id: "ReportSummary" });
export type ReportSummary = z.output<typeof reportSummarySchema>;

/** Everything that a reader could wrongly take for "it did not happen". */
export const missingSchema = z
  .object({
    what: z.enum([...notCapturedSchema.options, "screenshots", "requests", "sound"]),
    why: z.enum([
      "never_collected",
      "not_recorded",
      "removed_by_qa",
      "expired",
      "never_arrived",
      "deleted",
    ]),
    count: z.int().optional().describe("How many, when only some are missing"),
    since: timestamp.optional(),
  })
  .meta({ id: "Missing" });
export type Missing = z.output<typeof missingSchema>;

const sectionPreview = <T extends z.ZodType>(entry: T) =>
  z
    .object({ total: z.int(), entries: z.array(entry) })
    .nullable()
    .describe("null: not recorded, which says nothing about the page");

export const evidenceSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("capture"), capture_id: captureId }),
    z.object({
      kind: z.literal("files"),
      file_ids: z.array(z.string().max(MAX_ID)).min(1).max(MAX_FILES),
    }),
    z.object({ kind: z.literal("none"), reason: note }),
  ])
  .meta({
    id: "Evidence",
    description:
      "A capture from our extension, attached images or video, or the reason why there is neither",
  });
export type Evidence = z.output<typeof evidenceSchema>;

const testRuns = z.int().min(MIN_TEST_RUNS).max(MAX_TEST_RUNS);

export const reproductionTestSchema = z
  .object({
    path: line(MAX_TEST_LINE).describe("Where the test is in the project"),
    checks: line(MAX_TEST_LINE).describe("One line for QA on what the test does and looks at"),
    failed_before: testRuns.describe("How often it ran without the fix. It failed every time"),
    passed_after: testRuns.describe("How often it ran with the fix. It passed every time"),
  })
  .meta({
    id: "ReproductionTest",
    description:
      "A test that failed in every run without the fix and passed in every run with it. The fixer says so, and we did not run it. A test with another result does not belong here",
  });
export type ReproductionTest = z.output<typeof reproductionTestSchema>;

export const handoverSchema = z
  .object({
    commit: z
      .string()
      .regex(new RegExp(`^[0-9a-f]{${MIN_COMMIT},${MAX_COMMIT}}$`))
      .optional(),
    pull_request_url: webAddress(MAX_PULL_REQUEST_URL).optional(),
    test_url: webAddress(MAX_TEST_URL).optional().describe("Where QA can check the fix"),
    note: note.describe("One line on what changed"),
    before: evidenceSchema,
    after: evidenceSchema,
    test: reproductionTestSchema.optional(),
  })
  .superRefine((handover, context) => {
    if (!handover.commit && !handover.pull_request_url && !handover.test_url) {
      context.addIssue({
        code: "custom",
        path: ["commit"],
        message: "Add a commit, a pull request or a place to test",
      });
    }
  })
  .meta({ id: "Handover" });
export type Handover = z.output<typeof handoverSchema>;

export const verdictSchema = z
  .object({
    result: z.enum(["fixed", "still_broken", "cannot_check"]),
    by: memberIdSchema,
    at: timestamp,
    note: z.string().optional(),
    recheck_capture_id: captureId.optional(),
  })
  .meta({ id: "Verdict" });

/**
 * One try at fixing the bug. The handover is the fixer's words and never changes.
 * The verdict is QA's words, added once.
 */
export const attemptSchema = z
  .object({
    number: z.int().min(1),
    fixer: z.object({ member: memberIdSchema, via_token: viaToken }),
    handed_over_at: timestamp,
    handover: handoverSchema,
    verdict: orNull(verdictSchema),
  })
  .meta({ id: "Attempt" });
export type Attempt = z.output<typeof attemptSchema>;

/** A fixer thinks that there is nothing to fix. Only QA can close the report. */
export const closeProposalSchema = z
  .object({
    reason: closeReasonSchema,
    note: z.string(),
    by: memberIdSchema,
    via_token: viaToken,
    at: timestamp,
  })
  .meta({ id: "CloseProposal" });
export type CloseProposal = z.output<typeof closeProposalSchema>;

/** What a fixer reads first. The web viewer and the CLI show the same document. */
export const reportSchema = z
  .object({
    schema: z.literal(REPORT_SCHEMA),
    trust_notice: z.string(),
    report: reportSummarySchema.omit({ untrusted: true }).extend({
      possible_actions: z.array(actionNameSchema).describe("What you may do now"),
      previous_fixer: memberIdSchema.nullable().describe("Suggested when the report is open again"),
      close_reason: orNull(closeReasonSchema),
      follows: z.string().nullable().describe("The report whose fix may have caused this bug"),
    }),
    capture: captureInfoSchema.describe("The capture that the rest of this document shows"),
    other_captures: z.array(captureInfoSchema),
    files: z.array(assetSchema).describe("Images and videos attached to a handover"),
    summary: z
      .object({
        steps: z.int().nullable(),
        requests: z.int().nullable(),
        failed_requests: z.int().nullable(),
        uncaught_errors: z.int().nullable(),
      })
      .describe("null: not recorded"),
    environment: environmentSchema,
    missing: z.array(missingSchema).describe("What this capture does not have, and why"),
    redactions: redactionsSchema,
    untrusted: z.object({
      people: z.array(personSchema),
      qa: z
        .object({ title: z.string(), expected: z.string(), actual: z.string() })
        .describe("Written by the reporter"),
      page: z
        .object({
          url: z.string(),
          title: z.string(),
          missing_frames: z.array(z.string()),
          steps: sectionPreview(stepSchema),
          network: sectionPreview(requestSchema),
          logs: sectionPreview(logSchema),
        })
        .describe("Captured from the web page. Anyone who can write on that page can write here"),
      attempts: z
        .array(attemptSchema)
        .describe("Oldest first. Each handover is from a fixer and each verdict is from QA"),
      close_proposal: orNull(closeProposalSchema).describe("From a fixer, waiting for QA"),
    }),
  })
  .meta({ id: "Report" });
export type Report = z.output<typeof reportSchema>;

const attemptNumber = z
  .int()
  .min(1)
  .describe("The attempt that QA looked at. Refused when a newer one exists");

export const actionSchema = z
  .discriminatedUnion("action", [
    z.object({ action: z.literal("assign"), member: memberIdSchema.nullable() }),
    z.object({ action: z.literal("allow_attempt") }),
    z.object({ action: z.literal("accept") }),
    z.object({
      action: z.literal("hand_back"),
      reason: note,
      propose_close: closeReasonSchema.optional(),
    }),
    z.object({ action: z.literal("hand_over"), handover: handoverSchema }),
    z.object({ action: z.literal("confirm"), attempt: attemptNumber }),
    z.object({
      action: z.literal("still_broken"),
      attempt: attemptNumber,
      note: note.describe("One line on what QA saw"),
      recheck_capture_id: captureId.optional(),
    }),
    z.object({
      action: z.literal("cannot_check"),
      attempt: attemptNumber,
      note: note.describe("Such as: the test build does not start"),
    }),
    z.object({ action: z.literal("close"), reason: closeReasonSchema, note: note.optional() }),
    z.object({ action: z.literal("decline_close"), note }),
    z.object({ action: z.literal("reopen"), note }),
  ])
  .meta({ id: "Action" });
export type Action = z.output<typeof actionSchema>;

export const historyEntrySchema = z
  .object({
    id: z.string(),
    at: timestamp,
    by: memberIdSchema,
    via_token: viaToken,
    from: reportStatusSchema.nullable(),
    to: reportStatusSchema,
    what: z.enum(["created", "captured", ...actionNameSchema.options]),
    attempt: z.int().optional(),
    member: memberIdSchema.nullable().optional().describe("Who an assign action chose"),
    close_reason: closeReasonSchema.optional().describe("Proposed by a fixer, or given by QA"),
    untrusted: z.object({
      note: z.object({ source: textSourceSchema.exclude(["page"]), text: z.string() }).optional(),
    }),
  })
  .meta({ id: "HistoryEntry" });
export type HistoryEntry = z.output<typeof historyEntrySchema>;
