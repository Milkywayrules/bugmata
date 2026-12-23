import { z } from "zod";

export const reportStatusSchema = z
  .enum(["open", "in_progress", "fix_ready", "confirmed", "closed"])
  .meta({ id: "ReportStatus" });
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const actionNameSchema = z
  .enum([
    "assign",
    "accept",
    "hand_back",
    "hand_over",
    "confirm",
    "still_broken",
    "cannot_check",
    "close",
    "reopen",
  ])
  .meta({ id: "ActionName" });
export type ActionName = z.infer<typeof actionNameSchema>;

/**
 * The whole life of a report. A person and an AI take the same steps, and the
 * states do not depend on who is fixing.
 */
const TRANSITIONS: Record<ActionName, Partial<Record<ReportStatus, ReportStatus>>> = {
  assign: { open: "open" },
  accept: { open: "in_progress" },
  hand_back: { in_progress: "open" },
  hand_over: { in_progress: "fix_ready" },
  confirm: { fix_ready: "confirmed" },
  still_broken: { fix_ready: "open" },
  cannot_check: { fix_ready: "open" },
  close: { open: "closed", in_progress: "closed", fix_ready: "closed" },
  reopen: { confirmed: "open", closed: "open" },
};

/** Only a person with the QA role may take these. No token can. */
export const QA_ONLY_ACTIONS: readonly ActionName[] = [
  "confirm",
  "still_broken",
  "cannot_check",
  "close",
  "reopen",
];

/** After this many fixes that did not work, only a person in the web app can accept again. */
export const ATTEMPTS_BEFORE_PERSON = 3;

/** The status after an action, or undefined when the action is not possible now. */
export function nextStatus(status: ReportStatus, action: ActionName): ReportStatus | undefined {
  return TRANSITIONS[action][status];
}

export interface Actor {
  /** True for a token, false for a person signed in to the web app. */
  viaToken: boolean;
  isQa: boolean;
  /** Whether a token may work on reports. A signed-in member always may. */
  canWork: boolean;
  /** The report is with this member. Their AI counts as them. */
  isAssignee: boolean;
  /** Owner or admin of the workspace. */
  isAdmin: boolean;
}

/** Why this actor may not take the action, or undefined when they may. */
export function refusal(
  action: ActionName,
  actor: Actor,
  stillBrokenCount: number,
): "qa_only" | "no_work_scope" | "needs_person" | "assignee_only" | undefined {
  if (QA_ONLY_ACTIONS.includes(action)) {
    return actor.viaToken || !actor.isQa ? "qa_only" : undefined;
  }
  if (!actor.canWork) return "no_work_scope";
  if (action === "accept" && actor.viaToken && stillBrokenCount >= ATTEMPTS_BEFORE_PERSON) {
    return "needs_person";
  }
  if (action === "hand_over" && !actor.isAssignee) return "assignee_only";
  // An admin can free a report whose fixer has gone quiet, but no token can.
  if (action === "hand_back" && !actor.isAssignee && (actor.viaToken || !actor.isAdmin)) {
    return "assignee_only";
  }
  return undefined;
}

export function possibleActions(
  status: ReportStatus,
  actor: Actor,
  stillBrokenCount: number,
): ActionName[] {
  return actionNameSchema.options.filter(
    (action) => nextStatus(status, action) && !refusal(action, actor, stillBrokenCount),
  );
}
