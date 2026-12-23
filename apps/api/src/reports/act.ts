import {
  type Action,
  type ErrorCode,
  type Evidence,
  nextStatus,
  type Refusal,
  refusal,
} from "@usetarsee/contract";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Actor } from "../actor.ts";
import type { Transaction } from "../db/client.ts";
import { assets, attempts, captures, memberships, reports } from "../db/schema.ts";
import { Failure } from "../failure.ts";
import { newId } from "../id.ts";
import { findReport, progressOf, type ReportRow, roleOn } from "./show.ts";
import { writeEvent } from "./store.ts";

const REFUSALS = {
  qa_only: ["not_allowed", "Only a person with the QA role can do this, in the web app."],
  no_work_scope: ["not_allowed", "This token needs the scope reports:work."],
  assignee_only: ["not_allowed", "This report is with someone else. Accept it first."],
  person_only: ["not_allowed", "Only a person can do this, in the web app."],
  attempt_limit: [
    "needs_person",
    "Three fixes did not work. A person has to allow another attempt in the web app. You can keep working on the fix until then.",
  ],
  close_proposed: [
    "wrong_status",
    "A fixer proposed to close this report. It waits until QA closes it or declines.",
  ],
  nothing_proposed: ["wrong_status", "Nobody proposed to close this report."],
  nothing_to_allow: ["wrong_status", "This report does not need permission for another attempt."],
} as const satisfies Record<Refusal, [ErrorCode, string]>;
/** These say who may act, so they come before the status of the report. */
const ABOUT_THE_ACTOR: Refusal[] = ["qa_only", "no_work_scope", "person_only"];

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
    .select({ ready: assets.ready, goneSince: assets.goneSince })
    .from(assets)
    .where(eq(assets.captureId, id));
  if (files.some((file) => file.goneSince)) {
    throw missing(field, `Files of this "${role}" capture are gone. Make a new one.`);
  }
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
      .select({
        ready: assets.ready,
        captureId: assets.captureId,
        goneSince: assets.goneSince,
      })
      .from(assets)
      .where(and(eq(assets.reportId, report.id), inArray(assets.id, [...wanted])));
    if (
      files.length !== wanted.size ||
      files.some((file) => file.captureId !== null || file.goneSince)
    ) {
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
  const refused = refusal(action.action, role, progressOf(report));
  const to = nextStatus(report.status, action.action);
  if (refused && (to || ABOUT_THE_ACTOR.includes(refused))) {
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
  let memberId: string | null | undefined;
  let closeReason: ReportRow["closeReason"] | undefined;
  const release = () => Object.assign(change, { assigneeId: null, assigneeViaToken: false });

  const [lastAttempt] = await tx
    .select()
    .from(attempts)
    .where(eq(attempts.reportId, report.id))
    .orderBy(desc(attempts.number))
    .limit(1);
  const judge = async (
    verdict: "fixed" | "still_broken" | "cannot_check",
    seen: number,
    recheckCaptureId?: string,
  ) => {
    if (!lastAttempt) throw new Error("A report is ready to check but has no attempt");
    if (seen !== lastAttempt.number) {
      throw new Failure(
        "wrong_status",
        `You looked at attempt ${seen}, but attempt ${lastAttempt.number} is the one to check now.`,
      );
    }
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
      memberId = action.member;
      Object.assign(change, { assigneeId: memberId, assigneeViaToken: false });
      break;
    }
    case "allow_attempt":
      change.attemptAllowed = true;
      break;
    case "accept":
      Object.assign(change, {
        assigneeId: actor.userId,
        assigneeViaToken: actor.token !== undefined,
      });
      break;
    case "hand_back":
      note = action.reason;
      change.previousFixerId = report.assigneeId;
      release();
      if (action.propose_close) {
        closeReason = action.propose_close;
        change.closeProposal = {
          reason: action.propose_close,
          note: action.reason,
          by: actor.userId,
          via_token: actor.token !== undefined,
          at: new Date().toISOString(),
        };
      }
      break;
    case "hand_over": {
      const { handover } = action;
      await checkEvidence(tx, report, "before", handover.before);
      await checkEvidence(tx, report, "after", handover.after);
      attempt = (lastAttempt?.number ?? 0) + 1;
      // One permission is for one attempt, whatever QA answers.
      change.attemptAllowed = false;
      note = handover.note;
      await tx.insert(attempts).values({
        id: newId("att"),
        workspaceId: report.workspaceId,
        projectId: report.projectId,
        reportId: report.id,
        number: attempt,
        fixerId: actor.userId,
        viaToken: actor.token !== undefined,
        handover,
      });
      break;
    }
    case "confirm":
      await judge("fixed", action.attempt);
      break;
    case "still_broken":
      note = action.note;
      if (action.recheck_capture_id) {
        await checkCapture(tx, report, action.recheck_capture_id, "recheck", "recheck_capture_id");
      }
      await judge("still_broken", action.attempt, action.recheck_capture_id);
      change.stillBrokenCount = report.stillBrokenCount + 1;
      break;
    case "cannot_check":
      note = action.note;
      await judge("cannot_check", action.attempt);
      break;
    case "close":
      note = action.note;
      closeReason = action.reason;
      Object.assign(change, { closeReason, closeProposal: null });
      release();
      break;
    case "decline_close":
      note = action.note;
      change.closeProposal = null;
      break;
    case "reopen":
      note = action.note;
      Object.assign(change, { closeReason: null, stillBrokenCount: 0, attemptAllowed: false });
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
    memberId,
    closeReason,
    note,
  });
  return changed!;
}
