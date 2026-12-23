import type { Capture, CaptureRole } from "@usetarsee/contract";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { newFileSchema } from "@usetarsee/contract";
import type { Actor } from "../actor.ts";
import type { Transaction } from "../db/client.ts";
import { assets, captures, events, projects } from "../db/schema.ts";
import { Failure } from "../failure.ts";
import { newId } from "../id.ts";
import type { Storage } from "../storage.ts";
import type { AssetRow, ReportRow } from "./show.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** After this, the worker counts a file that did not arrive as gone. */
export const UPLOAD_GRACE = DAY;

type Place = Pick<ReportRow, "id" | "workspaceId" | "projectId">;
const inReport = (report: Place) => ({
  workspaceId: report.workspaceId,
  projectId: report.projectId,
  reportId: report.id,
});

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "video/webm": "webm",
  "video/mp4": "mp4",
};

type NewFile = z.output<typeof newFileSchema>;
type Timed = NewFile & { startMs?: number; durationMs?: number };

async function insertFiles(
  tx: Transaction,
  actor: Actor,
  report: Place,
  files: Timed[],
  source: AssetRow["source"],
  captureId: string | null,
): Promise<AssetRow[]> {
  if (files.length === 0) return [];
  const [project] = await tx
    .select({ keepDays: projects.keepDays })
    .from(projects)
    .where(eq(projects.id, report.projectId));
  const expiresAt = new Date(Date.now() + project!.keepDays * DAY);
  const rows = files.map((file, position) => {
    const id = newId("ast");
    return {
      id,
      ...inReport(report),
      captureId,
      userId: actor.userId,
      source,
      kind: file.kind,
      mediaType: file.media_type,
      bytes: file.bytes,
      position,
      expiresAt,
      startMs: file.startMs ?? null,
      durationMs: file.durationMs ?? null,
      // No workspace id: a project can move to another workspace, and its files stay.
      storageKey: `${report.projectId}/${report.id}/${id}.${EXTENSIONS[file.media_type]}`,
    };
  });
  const stored = await tx.insert(assets).values(rows).returning();
  return stored.toSorted((a, b) => a.position - b.position);
}

export const storeFiles = (tx: Transaction, actor: Actor, report: Place, files: NewFile[]) =>
  insertFiles(tx, actor, report, files, "fixer", null);

export async function storeCapture(
  tx: Transaction,
  actor: Actor,
  report: Place,
  role: CaptureRole,
  capture: Capture,
) {
  const [row] = await tx
    .insert(captures)
    .values({
      id: newId("cap"),
      ...inReport(report),
      role,
      kind: capture.kind,
      userId: actor.userId,
      clientId: capture.client_id,
      capturedAt: new Date(capture.captured_at),
      durationMs: capture.duration_ms,
      extensionVersion: capture.extension_version,
      page: capture.page,
      environment: capture.environment,
      notCaptured: capture.not_captured,
      redactions: capture.redactions,
      removed: capture.removed,
      steps: capture.steps,
      network: capture.network,
      logs: capture.logs,
      failedRequests: capture.network?.filter(
        (request) => request.error !== undefined || (request.status ?? 0) >= 400,
      ).length,
      uncaughtErrors: capture.logs?.filter((log) => log.kind === "exception").length,
    })
    .onConflictDoNothing()
    .returning();
  // Not visible, but there: it was sent for another report, or its report is deleted.
  if (!row) throw new Failure("invalid_request", "This capture is already used somewhere else.");
  const files = await insertFiles(
    tx,
    actor,
    report,
    capture.assets.map((asset) =>
      asset.kind === "video"
        ? { ...asset, startMs: asset.started_ms, durationMs: asset.duration_ms }
        : { ...asset, startMs: asset.taken_ms },
    ),
    role === "original" || role === "recheck" ? "qa" : "fixer",
    row.id,
  );
  return { capture: row, files };
}

export const writeEvent = (
  tx: Transaction,
  actor: Actor,
  report: Place,
  event: Pick<
    typeof events.$inferInsert,
    "what" | "fromStatus" | "toStatus" | "attempt" | "memberId" | "closeReason" | "note"
  >,
) =>
  tx.insert(events).values({
    id: newId("evt"),
    ...inReport(report),
    userId: actor.userId,
    viaToken: actor.token !== undefined,
    ...event,
  });

/**
 * Signed uploads for the files that are not there yet. None in the last hour
 * before we give up, so that no file arrives after its row was closed.
 */
export const signUploads = (storage: Storage, files: AssetRow[]) =>
  Promise.all(
    files
      .filter(
        (file) =>
          !file.ready &&
          !file.goneSince &&
          file.createdAt.getTime() + UPLOAD_GRACE - HOUR > Date.now(),
      )
      .map(async (file) => ({
        asset_id: file.id,
        index: file.position,
        kind: file.kind,
        method: "PUT" as const,
        ...(await storage.signUpload(file.storageKey, file)),
      })),
  );
