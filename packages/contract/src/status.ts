import { z } from "zod";

export const reportStatusSchema = z
  .enum(["open", "in_progress", "fix_ready", "confirmed", "closed"])
  .meta({ id: "ReportStatus" });
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const actionNameSchema = z
  .enum([
    "assign",
    "allow_attempt",
    "accept",
    "hand_back",
    "hand_over",
    "confirm",
    "still_broken",
    "cannot_check",
    "close",
    "decline_close",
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
  allow_attempt: { open: "open" },
  accept: { open: "in_progress" },
  hand_back: { in_progress: "open" },
  hand_over: { in_progress: "fix_ready" },
  confirm: { fix_ready: "confirmed" },
  still_broken: { fix_ready: "open" },
  cannot_check: { fix_ready: "open" },
  close: { open: "closed" },
  decline_close: { open: "open" },
  reopen: { confirmed: "open", closed: "open" },
};

/** Only a person with the QA role may take these. No token can. */
export const QA_ONLY_ACTIONS: readonly ActionName[] = [
  "confirm",
  "still_broken",
  "cannot_check",
  "close",
  "decline_close",
  "reopen",
];

/** After this many rejected fixes, a person has to allow each further attempt. */
export const ATTEMPTS_BEFORE_PERSON = 3;

/** The status after an action, or undefined when the action is not possible now. */
export function nextStatus(status: ReportStatus, action: ActionName): ReportStatus | undefined {
  return TRANSITIONS[action][status];
}

export interface Progress {
  stillBrokenCount: number;
  /** A person has allowed the next attempt since the last rejection. */
  attemptAllowed: boolean;
  /** A fixer handed the report back and proposed to close it. */
  closeProposed: boolean;
}

export const blockSchema = z.enum(["close_proposed", "attempt_limit"]).meta({
  id: "Block",
  description:
    "Why nobody can accept an open report: QA has to answer a proposal to close it, or a person has to allow another attempt",
});
export type Block = z.output<typeof blockSchema>;

/** What an open report waits for before anyone can accept it. */
export function blockOf(progress: Progress): Block | undefined {
  if (progress.closeProposed) return "close_proposed";
  if (progress.stillBrokenCount >= ATTEMPTS_BEFORE_PERSON && !progress.attemptAllowed) {
    return "attempt_limit";
  }
  return undefined;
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

export type Refusal =
  | "qa_only"
  | "no_work_scope"
  | "person_only"
  | "assignee_only"
  | "nothing_proposed"
  | "nothing_to_allow"
  | Block;

/** Why this actor may not take the action, or undefined when they may. */
export function refusal(action: ActionName, actor: Actor, progress: Progress): Refusal | undefined {
  if (QA_ONLY_ACTIONS.includes(action)) {
    if (actor.viaToken || !actor.isQa) return "qa_only";
    return action === "decline_close" && !progress.closeProposed ? "nothing_proposed" : undefined;
  }
  if (!actor.canWork) return "no_work_scope";
  switch (action) {
    case "allow_attempt":
      if (actor.viaToken) return "person_only";
      return blockOf({ ...progress, closeProposed: false }) ? undefined : "nothing_to_allow";
    case "accept":
      return blockOf(progress);
    case "hand_over":
      return actor.isAssignee ? undefined : "assignee_only";
    case "hand_back":
      // An admin can free a report whose fixer has gone quiet, but no token can.
      return actor.isAssignee || (actor.isAdmin && !actor.viaToken) ? undefined : "assignee_only";
    default:
      return undefined;
  }
}

export function possibleActions(
  status: ReportStatus,
  actor: Actor,
  progress: Progress,
): ActionName[] {
  return actionNameSchema.options.filter(
    (action) => nextStatus(status, action) && !refusal(action, actor, progress),
  );
}
