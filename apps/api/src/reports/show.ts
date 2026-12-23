import {
  type Attempt,
  type Actor as Role,
  type Report,
  type ReportSummary,
  blockOf,
  PREVIEW_ENTRIES,
  possibleActions,
  type Missing,
  type Progress,
  REPORT_SCHEMA,
  SECTIONS,
  TRUST_NOTICE,
} from "@usetarsee/contract";
import { and, asc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Actor } from "../actor.ts";
import type { Transaction } from "../db/client.ts";
import { assets, attempts, captures, memberships, reports, users } from "../db/schema.ts";
import { notFound } from "../failure.ts";

export type ReportRow = typeof reports.$inferSelect;
export type AssetRow = typeof assets.$inferSelect;

/** A page of a list that is stored as one JSON array. */
export const slice = <T>(column: AnyPgColumn, from: number, count: number) =>
  sql<
    T[] | null
  >`jsonb_path_query_array(${column}, '$[$from to $to]', jsonb_build_object('from', ${from}::int, 'to', ${from + count - 1}::int))`;
export const size = (column: AnyPgColumn) => sql<number | null>`jsonb_array_length(${column})`;

// The long lists stay in the database unless someone asks for them.
const { steps, network, logs, ...captureInfo } = getTableColumns(captures);
type CaptureInfoRow = Omit<typeof captures.$inferSelect, "steps" | "network" | "logs">;

export async function findReport(tx: Transaction, id: string, lock = false): Promise<ReportRow> {
  const query = tx.select().from(reports).where(eq(reports.id, id));
  const [report] = await (lock ? query.for("update") : query);
  if (!report) throw notFound("report");
  return report;
}

/** What this actor may do with this report. Every action asks this first. */
export async function roleOn(tx: Transaction, actor: Actor, report: ReportRow): Promise<Role> {
  const [mine] = await tx
    .select()
    .from(memberships)
    .where(
      and(eq(memberships.workspaceId, report.workspaceId), eq(memberships.userId, actor.userId)),
    );
  if (!mine) throw notFound("report");
  return {
    viaToken: actor.token !== undefined,
    canWork: actor.token?.scopes.includes("reports:work") ?? true,
    isQa: mine.isQa,
    isAdmin: mine.role !== "member",
    isAssignee: report.assigneeId === actor.userId,
  };
}

export const progressOf = (report: ReportRow): Progress => ({
  stillBrokenCount: report.stillBrokenCount,
  attemptAllowed: report.attemptAllowed,
  closeProposed: report.closeProposal !== null,
});

async function people(tx: Transaction, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id) => id != null))];
  if (wanted.length === 0) return [];
  return tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, wanted));
}

const summaryOf = (report: ReportRow): Omit<ReportSummary, "untrusted"> => ({
  id: report.id,
  project_id: report.projectId,
  number: report.number,
  status: report.status,
  reporter: report.reporterId,
  assignee: report.assigneeId
    ? { member: report.assigneeId, via_token: report.assigneeViaToken }
    : null,
  blocked: (report.status === "open" && blockOf(progressOf(report))) || null,
  still_broken_count: report.stillBrokenCount,
  created_at: report.createdAt.toISOString(),
  updated_at: report.updatedAt.toISOString(),
});

export async function showSummaries(tx: Transaction, rows: ReportRow[]): Promise<ReportSummary[]> {
  const known = await people(
    tx,
    rows.flatMap((report) => [report.reporterId, report.assigneeId]),
  );
  return rows.map((report) => ({
    ...summaryOf(report),
    untrusted: {
      title: report.title,
      people: known.filter(({ id }) => id === report.reporterId || id === report.assigneeId),
    },
  }));
}

export const showAsset = (asset: AssetRow) => ({
  id: asset.id,
  kind: asset.kind,
  media_type: asset.mediaType,
  bytes: asset.bytes,
  by: asset.userId,
  source: asset.source,
  expires_at: asset.expiresAt.toISOString(),
  ...(asset.goneSince && asset.goneWhy
    ? {
        state: "gone" as const,
        gone: { since: asset.goneSince.toISOString(), why: asset.goneWhy },
      }
    : { state: asset.ready ? ("ready" as const) : ("waiting_for_upload" as const) }),
  ...(asset.startMs !== null && { start_ms: asset.startMs }),
  ...(asset.durationMs !== null && { duration_ms: asset.durationMs }),
});

export const showCapture = (capture: CaptureInfoRow, files: AssetRow[]) => ({
  id: capture.id,
  role: capture.role,
  kind: capture.kind,
  by: capture.userId,
  captured_at: capture.capturedAt.toISOString(),
  duration_ms: capture.durationMs,
  extension_version: capture.extensionVersion,
  assets: files.filter((file) => file.captureId === capture.id).map(showAsset),
});

const showAttempt = (attempt: typeof attempts.$inferSelect): Attempt => ({
  number: attempt.number,
  fixer: { member: attempt.fixerId, via_token: attempt.viaToken },
  handed_over_at: attempt.handedOverAt.toISOString(),
  handover: attempt.handover,
  verdict:
    attempt.verdict && attempt.verdictBy && attempt.verdictAt
      ? {
          result: attempt.verdict,
          by: attempt.verdictBy,
          at: attempt.verdictAt.toISOString(),
          ...(attempt.verdictNote !== null && { note: attempt.verdictNote }),
          ...(attempt.recheckCaptureId !== null && {
            recheck_capture_id: attempt.recheckCaptureId,
          }),
        }
      : null,
});

const NEVER_COLLECTED = new Set(["request_bodies", "typed_values", "url_parameters"]);

/** We work this out ourselves where we can, in case the sender forgot to say it. */
function missingFrom(capture: CaptureInfoRow, files: AssetRow[]): Missing[] {
  const what = new Set(capture.notCaptured);
  if (capture.kind === "screenshot") for (const name of SECTIONS) what.add(name);
  const { video, sound, ...counts } = capture.removed;
  for (const kind of ["screenshot", "video"] as const) {
    const removed = kind === "video" ? video : counts.screenshots > 0;
    if (removed || files.some((file) => file.kind === kind)) what.delete(kind);
    else what.add(kind);
  }
  return [
    ...[...what].map((name) => ({
      what: name,
      why: NEVER_COLLECTED.has(name) ? ("never_collected" as const) : ("not_recorded" as const),
    })),
    ...(["steps", "requests", "logs", "screenshots"] as const)
      .filter((name) => counts[name] > 0)
      .map((name) => ({ what: name, why: "removed_by_qa" as const, count: counts[name] })),
    ...(video ? [{ what: "video" as const, why: "removed_by_qa" as const }] : []),
    ...(sound ? [{ what: "sound" as const, why: "removed_by_qa" as const }] : []),
    ...files.flatMap((file) =>
      file.goneSince && file.goneWhy
        ? [{ what: file.kind, why: file.goneWhy, since: file.goneSince.toISOString() }]
        : [],
    ),
  ];
}

const preview = <T>(total: number | null, entries: T[] | null) =>
  total === null || entries === null ? null : { total, entries };

/** The document that a fixer reads first, in the web app and in the CLI. */
export async function showReport(
  tx: Transaction,
  actor: Actor,
  reportId: string,
  captureId?: string,
): Promise<Report> {
  const report = await findReport(tx, reportId);
  const role = await roleOn(tx, actor, report);
  const all = await tx
    .select(captureInfo)
    .from(captures)
    .where(eq(captures.reportId, reportId))
    .orderBy(asc(captures.createdAt), asc(captures.id));
  const shown = all.find((capture) =>
    captureId ? capture.id === captureId : capture.role === "original",
  );
  if (!shown) throw notFound("capture");

  type Lists = Report["untrusted"]["page"];
  type Entry<K extends (typeof SECTIONS)[number]> = NonNullable<Lists[K]>["entries"][number];
  const [lists] = await tx
    .select({
      steps: slice<Entry<"steps">>(steps, 0, PREVIEW_ENTRIES),
      stepCount: size(steps),
      network: slice<Entry<"network">>(network, 0, PREVIEW_ENTRIES),
      requestCount: size(network),
      logs: slice<Entry<"logs">>(logs, 0, PREVIEW_ENTRIES),
      logCount: size(logs),
    })
    .from(captures)
    .where(eq(captures.id, shown.id));
  const files = await tx
    .select()
    .from(assets)
    .where(eq(assets.reportId, reportId))
    .orderBy(asc(assets.createdAt), asc(assets.position));
  const tries = await tx
    .select()
    .from(attempts)
    .where(eq(attempts.reportId, reportId))
    .orderBy(asc(attempts.number));
  const known = await people(tx, [
    report.reporterId,
    report.assigneeId,
    report.previousFixerId,
    report.closeProposal?.by,
    ...all.map((capture) => capture.userId),
    ...files.map((file) => file.userId),
    ...tries.flatMap((attempt) => [attempt.fixerId, attempt.verdictBy]),
  ]);

  return {
    schema: REPORT_SCHEMA,
    trust_notice: TRUST_NOTICE,
    report: {
      ...summaryOf(report),
      possible_actions: possibleActions(report.status, role, progressOf(report)),
      previous_fixer: report.previousFixerId,
      close_reason: report.closeReason,
      follows: report.follows,
    },
    capture: showCapture(shown, files),
    other_captures: all
      .filter((capture) => capture !== shown)
      .map((capture) => showCapture(capture, files)),
    files: files.filter((file) => file.captureId === null).map(showAsset),
    summary: {
      steps: lists!.stepCount,
      requests: lists!.requestCount,
      failed_requests: shown.failedRequests,
      uncaught_errors: shown.uncaughtErrors,
    },
    environment: shown.environment,
    missing: missingFrom(
      shown,
      files.filter((file) => file.captureId === shown.id),
    ),
    redactions: shown.redactions,
    untrusted: {
      people: known,
      qa: { title: report.title, expected: report.expected, actual: report.actual },
      page: {
        ...shown.page,
        steps: preview(lists!.stepCount, lists!.steps),
        network: preview(lists!.requestCount, lists!.network),
        logs: preview(lists!.logCount, lists!.logs),
      },
      attempts: tries.map(showAttempt),
      close_proposal: report.closeProposal,
    },
  };
}
