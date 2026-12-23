import {
  type Action,
  type ErrorCode,
  type Evidence,
  nextStatus,
  refusal,
} from "@usetarsee/contract";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Actor } from "../actor.ts";
import type { Transaction } from "../db/client.ts";
import { assets, attempts, captures, memberships, reports } from "../db/schema.ts";
import { Failure } from "../failure.ts";
import { newId } from "../id.ts";
import { findReport, type ReportRow, roleOn } from "./show.ts";
import { writeEvent } from "./store.ts";

const REFUSALS = {
  qa_only: ["not_allowed", "Only a person with the QA role can do this, in the web app."],
  no_work_scope: ["not_allowed", "This token needs the scope reports:work."],
  assignee_only: ["not_allowed", "This report is with someone else. Accept it first."],
  needs_person: [
    "needs_person",
    "Three fixes did not work. A person has to accept this report in the web app.",
  ],
} as const satisfies Record<string, [ErrorCode, string]>;

const missing = (field: string, message: string) =>
  new Failure("invalid_request", message, [{ path: field, message }]);

async function checkCapture(
  tx: Transaction,
  report: ReportRow,
  id: string,
  role: "before" | "after" | "recheck",
  field: string,
) {
  const [capture] = await tx
    .select({ role: captures.role })
    .from(captures)
    .where(and(eq(captures.id, id), eq(captures.reportId, report.id)));
  if (capture?.role !== role) {
    throw missing(field, `This report has no "${role}" capture with that id.`);
  }
  const files = await tx
    .select({ ready: assets.ready })
    .from(assets)
    .where(eq(assets.captureId, id));
  if (files.some((file) => !file.ready)) {
    throw new Failure("upload_incomplete", `Finish uploading the "${role}" capture first.`);
  }
}

async function checkEvidence(
  tx: Transaction,
  report: ReportRow,
  side: "before" | "after",
  evidence: Evidence,
) {
  if (evidence.kind === "capture") {
    await checkCapture(tx, report, evidence.capture_id, side, `handover.${side}.capture_id`);
  }
  if (evidence.kind === "files") {
    const wanted = new Set(evidence.file_ids);
    const files = await tx
      .select({ ready: assets.ready, captureId: assets.captureId })
      .from(assets)
      .where(and(eq(assets.reportId, report.id), inArray(assets.id, [...wanted])));
    if (files.length !== wanted.size || files.some((file) => file.captureId !== null)) {
      throw missing(`handover.${side}.file_ids`, "Some of these files are not on this report.");
    }
    if (files.some((file) => !file.ready)) {
      throw new Failure("upload_incomplete", `Finish uploading the "${side}" files first.`);
    }
  }
}

/** Moves a report on. The row stays locked, so two people cannot both accept it. */
export async function act(
  tx: Transaction,
  actor: Actor,
  reportId: string,
  action: Action,
): Promise<ReportRow> {
  const report = await findReport(tx, reportId, true);
  const role = await roleOn(tx, actor, report);
  const refused = refusal(action.action, role, report.stillBrokenCount);
  const to = nextStatus(report.status, action.action);
  // Say "wrong status" first when both apply, except to those who may never do it.
  if (refused && (refused !== "assignee_only" || to)) {
    const [code, message] = REFUSALS[refused];
    throw new Failure(code, message);
  }
  if (!to) {
    throw new Failure(
      "wrong_status",
      `This report is ${report.status}, so ${action.action} is not possible now.`,
    );
  }

  const change: Partial<ReportRow> = {};
  let attempt: number | undefined;
  let note: string | undefined;
  const release = () => Object.assign(change, { assigneeId: null, assigneeViaAgent: false });

  const [lastAttempt] = await tx
    .select()
    .from(attempts)
    .where(eq(attempts.reportId, report.id))
    .orderBy(desc(attempts.number))
    .limit(1);
  const judge = async (
    verdict: "fixed" | "still_broken" | "cannot_check",
    recheckCaptureId?: string,
  ) => {
    if (!lastAttempt) throw new Error("A report is ready to check but has no attempt");
    attempt = lastAttempt.number;
    await tx
      .update(attempts)
      .set({
        verdict,
        verdictBy: actor.userId,
        verdictAt: new Date(),
        verdictNote: note ?? null,
        recheckCaptureId: recheckCaptureId ?? null,
      })
      .where(eq(attempts.id, lastAttempt.id));
    if (verdict !== "fixed") {
      release();
      change.previousFixerId = lastAttempt.fixerId;
    }
  };

  switch (action.action) {
    case "assign": {
      if (action.member !== null) {
        const [member] = await tx
          .select({ id: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.workspaceId, report.workspaceId),
              eq(memberships.userId, action.member),
            ),
          );
        if (!member) throw missing("member", "This person is not in the workspace.");
      }
      Object.assign(change, { assigneeId: action.member, assigneeViaAgent: false });
      break;
    }
    case "accept":
      Object.assign(change, {
        assigneeId: actor.userId,
        assigneeViaAgent: actor.token !== undefined,
      });
      break;
    case "hand_back":
      note = action.reason;
      change.previousFixerId = report.assigneeId;
      release();
      break;
    case "hand_over": {
      const { handover } = action;
      await checkEvidence(tx, report, "before", handover.before);
      await checkEvidence(tx, report, "after", handover.after);
      attempt = (lastAttempt?.number ?? 0) + 1;
      note = handover.note;
      await tx.insert(attempts).values({
        id: newId("att"),
        workspaceId: report.workspaceId,
        projectId: report.projectId,
        reportId: report.id,
        number: attempt,
        fixerId: actor.userId,
        viaAgent: actor.token !== undefined,
        handover,
      });
      break;
    }
    case "confirm":
      await judge("fixed");
      break;
    case "still_broken":
      note = action.note;
      if (action.recheck_capture_id) {
        await checkCapture(tx, report, action.recheck_capture_id, "recheck", "recheck_capture_id");
      }
      await judge("still_broken", action.recheck_capture_id);
      change.stillBrokenCount = report.stillBrokenCount + 1;
      break;
    case "cannot_check":
      note = action.note;
      await judge("cannot_check");
      break;
    case "close":
      note = action.note;
      change.closeReason = action.reason;
      release();
      break;
    case "reopen":
      note = action.note;
      change.closeReason = null;
      change.previousFixerId = report.assigneeId ?? report.previousFixerId;
      release();
      break;
  }

  const [changed] = await tx
    .update(reports)
    .set({ ...change, status: to, updatedAt: new Date() })
    .where(eq(reports.id, report.id))
    .returning();
  await writeEvent(tx, actor, report, {
    what: action.action,
    fromStatus: report.status,
    toStatus: to,
    attempt,
    note,
  });
  return changed!;
}
