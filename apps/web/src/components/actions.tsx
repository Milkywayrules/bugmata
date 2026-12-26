import { type Action, actOnReport, type Report } from "@bugmata/contract/client";
import { MAX_NOTE } from "@bugmata/contract/rules";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@bugmata/ui/alert";
import { Button } from "@bugmata/ui/button";
import { Checkbox } from "@bugmata/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@bugmata/ui/dialog";
import { Field, FieldLabel } from "@bugmata/ui/field";
import { NativeSelect, NativeSelectOption } from "@bugmata/ui/native-select";
import { actionText, closeReasonText, confirmText, doneText } from "@bugmata/ui/text";
import { Textarea } from "@bugmata/ui/textarea";
import { toast } from "@bugmata/ui/toast";
import {
  Children,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { membersQuery } from "../lib/queries.ts";
import { findStatus, namesIn } from "./report-view.tsx";
import { formatWhen } from "./when.tsx";
import { useAction } from "../lib/action.ts";

type Name = Action["action"];
interface Look {
  /** The question for actions that need a line of text. */
  ask?: string;
  /** Whether the person also picks a reason to close. */
  reason?: "needed" | "optional";
  /** Picks a teammate instead of writing a line. */
  member?: boolean;
}

const VERDICTS: readonly Name[] = ["confirm", "still_broken", "cannot_check"];

// Handing over has a page of its own.
const LOOK: Partial<Record<Name, Look>> = {
  accept: {},
  allow_attempt: {},
  assign: { member: true },
  hand_back: { ask: "Why are you giving it back?", reason: "optional" },
  confirm: {},
  still_broken: { ask: confirmText.stillBrokenNote },
  cannot_check: { ask: confirmText.cannotCheckNote },
  close: { ask: "Why is there nothing to fix?", reason: "needed" },
  decline_close: { ask: "Why should it stay open?" },
  reopen: { ask: "Why are you reopening it?" },
};
/** The next thing that somebody has to do. Everything else is quieter. */
const MAIN: readonly Name[] = ["accept", "allow_attempt", "confirm"];

/** Which of these a person may do now. The server decides, and this only shows it. */
export function Actions({
  report,
  only,
  attempt = report.untrusted.attempts.at(-1)?.number,
  children,
}: {
  report: Report;
  only: readonly Name[];
  /** The attempt that is on screen. */
  attempt?: number | undefined;
  /** More buttons for the same row. */
  children?: ReactNode;
}) {
  const client = useQueryClient();
  // Holds the attempt that was on screen when the form opened. The report behind
  // it can change, and a verdict must not land on an attempt that QA did not see.
  const [asking, setAsking] = useState<{
    name: Name;
    attempt: number | undefined;
    opener: HTMLElement;
  }>();
  const done = useRef(false);
  const act = useAction({
    mutationFn: (action: Action) => actOnReport(report.report.id, action),
    onMutate: () => {
      done.current = false;
    },
    onSuccess: (_, action) => {
      done.current = true;
      setAsking(undefined);
      // The button that was pressed often goes away.
      findStatus()?.focus();
      const isCleared = action.action === "assign" && action.member === null;
      toast.add({ title: isCleared ? "Nobody is assigned" : doneText[action.action] });
    },
    onError: (error, action) => {
      // The card around the buttons can go away when the report loads again, and
      // a message in it would go too. The check page keeps its form.
      if (!asking || !VERDICTS.includes(action.action)) {
        toast.add({ title: "That didn't work", description: error.message, priority: "high" });
      }
    },
    // Also after a refusal, because it often means that someone was faster.
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["report", report.report.id] }),
        client.invalidateQueries({ queryKey: ["reports", report.report.project_id] }),
      ]),
  });
  const run = (name: Name, seen: number | undefined, more: object = {}) =>
    act.mutate({
      action: name,
      ...(VERDICTS.includes(name) && { attempt: seen }),
      ...more,
    } as Action);
  const names = report.report.possible_actions.filter((name) => LOOK[name] && only.includes(name));
  const look = asking && LOOK[asking.name];

  // Somebody else's change can take a button away, also while it has the focus.
  const acted = !act.isIdle;
  const focused = useRef<Element>(null);
  useEffect(() => () => {
    if (document.activeElement !== document.body) return;
    if (acted || (focused.current && !focused.current.isConnected)) {
      focused.current = null;
      findStatus()?.focus({ preventScroll: true });
    }
  });

  const focusAfter = () => ((done.current || !asking?.opener.isConnected) && findStatus()) || true;

  if (names.length === 0 && !asking && Children.count(children) === 0) return null;
  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap gap-2"
        onFocus={(event) => {
          focused.current = event.target;
        }}
      >
        {names.map((name) => (
          <Button
            key={name}
            variant={MAIN.includes(name) ? "default" : "outline"}
            disabled={act.isPending}
            // Keeps the focus here when the server refuses.
            focusableWhenDisabled
            onClick={(event) => {
              if (LOOK[name]?.ask || LOOK[name]?.member) {
                act.reset();
                setAsking({ name, attempt, opener: event.currentTarget });
              } else run(name, attempt);
            }}
          >
            {actionText[name]}
          </Button>
        ))}
        {children}
      </div>
      <Dialog open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && look?.member && (
          <AssignForm
            report={report}
            focusAfter={focusAfter}
            pending={act.isPending}
            error={act.error?.message}
            onSubmit={(member) => run("assign", undefined, { member })}
          />
        )}
        {asking && look?.ask && (
          <ReasonForm
            label={actionText[asking.name]}
            look={look}
            title={
              VERDICTS.includes(asking.name)
                ? `${actionText[asking.name]}: attempt ${asking.attempt}`
                : actionText[asking.name]
            }
            proposed={report.untrusted.close_proposal?.reason}
            recheck={asking.name === "still_broken" ? newRecheck(report) : undefined}
            focusAfter={focusAfter}
            pending={act.isPending}
            error={act.error?.message}
            onSubmit={(note, reason, recheckId) =>
              run(
                asking.name,
                asking.attempt,
                asking.name === "hand_back"
                  ? { reason: note, ...(reason && { propose_close: reason }) }
                  : {
                      note,
                      ...(look.reason && { reason }),
                      ...(recheckId && { recheck_capture_id: recheckId }),
                    },
              )
            }
          />
        )}
      </Dialog>
    </div>
  );
}

/** A capture that QA added after the last handover, and that no answer uses yet. */
function newRecheck({ other_captures, untrusted }: Report) {
  const since = untrusted.attempts.at(-1)?.handed_over_at ?? "";
  return other_captures.findLast(
    ({ role, captured_at, assets }) =>
      role === "recheck" && captured_at > since && assets.every(({ state }) => state === "ready"),
  );
}

function AssignForm({
  report,
  focusAfter,
  pending,
  error,
  onSubmit,
}: {
  report: Report;
  focusAfter: () => HTMLElement | true;
  pending: boolean;
  error: string | undefined;
  onSubmit: (member: string | null) => void;
}) {
  const id = useId();
  const { me } = useRouteContext({ from: "/_app" });
  const workspace = me.workspaces.find(({ projects }) =>
    projects.some((project) => project.id === report.report.project_id),
  );
  const members = useQuery({
    ...membersQuery(workspace?.id ?? ""),
    enabled: workspace !== undefined,
  });
  const nameOf = namesIn(members.data?.members ?? [], me.person.id);
  const now = report.report.assignee?.member ?? "";
  const [member, setMember] = useState(now);
  return (
    <DialogContent finalFocus={focusAfter}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) onSubmit(member || null);
        }}
      >
        <DialogHeader>
          <DialogTitle>{actionText.assign}</DialogTitle>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Who should fix this?</FieldLabel>
          <NativeSelect
            id={id}
            className="w-full"
            value={member}
            disabled={!members.data}
            onChange={(event) => setMember(event.target.value)}
          >
            <NativeSelectOption value="">Nobody</NativeSelectOption>
            {members.data?.members.map((each) => (
              <NativeSelectOption key={each.id} value={each.id}>
                {nameOf(each.id, true)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {(error ?? members.error) && (
          <Alert variant="destructive">
            <AlertDescription>{error ?? members.error?.message}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button
            type="submit"
            disabled={pending || !members.data || member === now}
            focusableWhenDisabled
          >
            Save
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function ReasonForm({
  label,
  look,
  title,
  proposed = "not_a_bug",
  recheck,
  focusAfter,
  pending,
  error,
  onSubmit,
}: {
  label: string;
  look: Look;
  title: string;
  proposed: keyof typeof closeReasonText | undefined;
  recheck: Report["other_captures"][number] | undefined;
  focusAfter: () => HTMLElement | true;
  pending: boolean;
  error: string | undefined;
  onSubmit: (note: string, reason: string, recheckId?: string) => void;
}) {
  const id = useId();
  const [note, setNote] = useState("");
  const [reason, setReason] = useState<string>(look.reason === "optional" ? "" : proposed);
  const [withRecheck, setWithRecheck] = useState(true);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending) onSubmit(note, reason, withRecheck ? recheck?.id : undefined);
  };
  return (
    <DialogContent finalFocus={focusAfter}>
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {look.reason && (
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>
              {look.reason === "optional" ? "Should QA close it?" : "Reason"}
            </FieldLabel>
            <NativeSelect
              id={`${id}-reason`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {look.reason === "optional" && (
                <NativeSelectOption value="">No, someone else can fix it</NativeSelectOption>
              )}
              {Object.entries(closeReasonText).map(([value, text]) => (
                <NativeSelectOption key={value} value={value}>
                  {look.reason === "optional" ? `Yes: ${text}` : text}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-note`}>{look.ask}</FieldLabel>
          <Textarea
            id={`${id}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={MAX_NOTE}
            required
          />
        </Field>
        {recheck && (
          <Field orientation="horizontal">
            <Checkbox
              id={`${id}-recheck`}
              checked={withRecheck}
              onCheckedChange={(checked) => setWithRecheck(checked)}
            />
            <FieldLabel htmlFor={`${id}-recheck`}>
              Add the new recording from {formatWhen(recheck.captured_at)}
            </FieldLabel>
          </Field>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="submit" disabled={pending} focusableWhenDisabled>
            {label}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
