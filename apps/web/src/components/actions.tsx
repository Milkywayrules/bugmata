import { type Action, actOnReport, type Report } from "@usetarsee/contract/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@usetarsee/ui/dialog";
import { Field, FieldLabel } from "@usetarsee/ui/field";
import { NativeSelect, NativeSelectOption } from "@usetarsee/ui/native-select";
import { actionText, closeReasonText, confirmText, doneText } from "@usetarsee/ui/text";
import { Textarea } from "@usetarsee/ui/textarea";
import { toast } from "@usetarsee/ui/toast";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { findStatus } from "./report-view.tsx";

type Name = Action["action"];
interface Look {
  /** The question for actions that need a line of text. */
  ask?: string;
  /** Whether the person also picks a reason to close. */
  reason?: boolean;
}

const VERDICTS: readonly Name[] = ["confirm", "still_broken", "cannot_check"];

// Assigning and handing over need forms of their own, which are not built yet.
const LOOK: Partial<Record<Name, Look>> = {
  accept: {},
  allow_attempt: {},
  hand_back: { ask: "Why do you give it back?" },
  confirm: {},
  still_broken: { ask: confirmText.stillBrokenNote },
  cannot_check: { ask: confirmText.cannotCheckNote },
  close: { ask: "Why is there nothing to fix?", reason: true },
  decline_close: { ask: "Why is this a bug?" },
  reopen: { ask: "Why do you open it again?" },
};
/** The next thing that somebody has to do. Everything else is quieter. */
const MAIN: readonly Name[] = ["accept", "allow_attempt", "confirm"];

/** Which of these a person may do now. The server decides, and this only shows it. */
export function Actions({ report, only }: { report: Report; only: readonly Name[] }) {
  const client = useQueryClient();
  // Holds the attempt that was on screen when the form opened. The report behind
  // it can change, and a verdict must not land on an attempt that QA did not see.
  const [asking, setAsking] = useState<{
    name: Name;
    attempt: number | undefined;
    opener: HTMLElement;
  }>();
  const attempt = report.untrusted.attempts.at(-1)?.number;
  const done = useRef(false);
  const act = useMutation({
    mutationFn: async (action: Action) => {
      await actOnReport(report.report.id, action);
      return { action: action.action };
    },
    onMutate: () => {
      done.current = false;
    },
    onSuccess: ({ action }) => {
      done.current = true;
      setAsking(undefined);
      // The button that was pressed often goes away.
      findStatus()?.focus();
      toast.add({ title: doneText[action] });
    },
    onError: (error, { action }) => {
      // The card around the buttons can go away when the report loads again, and
      // a message in it would go too. QA's card stays, and so does its form.
      if (!asking || action === "hand_back") {
        toast.add({ title: "That did not work", description: error.message, priority: "high" });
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

  // After an action, somebody else's change can take the button away as well.
  const acted = !act.isIdle;
  useEffect(() => () => {
    if (acted && document.activeElement === document.body) {
      findStatus()?.focus({ preventScroll: true });
    }
  });

  if (names.length === 0 && !asking) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {names.map((name) => (
          <Button
            key={name}
            variant={MAIN.includes(name) ? "default" : "outline"}
            disabled={act.isPending}
            // Keeps the focus here when the server refuses.
            focusableWhenDisabled
            onClick={(event) => {
              act.reset();
              if (LOOK[name]?.ask) setAsking({ name, attempt, opener: event.currentTarget });
              else run(name, attempt);
            }}
          >
            {actionText[name]}
          </Button>
        ))}
      </div>
      <Dialog open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && look && (
          <ReasonForm
            label={actionText[asking.name]}
            look={look}
            title={
              VERDICTS.includes(asking.name)
                ? `${actionText[asking.name]}: attempt ${asking.attempt}`
                : actionText[asking.name]
            }
            proposed={report.untrusted.close_proposal?.reason}
            focusAfter={() =>
              ((done.current || !asking.opener.isConnected) && findStatus()) || true
            }
            pending={act.isPending}
            error={act.error?.message}
            onSubmit={(note, reason) =>
              run(asking.name, asking.attempt, {
                [asking.name === "hand_back" ? "reason" : "note"]: note,
                ...(look.reason && { reason }),
              })
            }
          />
        )}
      </Dialog>
    </div>
  );
}

function ReasonForm({
  label,
  look,
  title,
  proposed = "not_a_bug",
  focusAfter,
  pending,
  error,
  onSubmit,
}: {
  label: string;
  look: Look;
  title: string;
  proposed: keyof typeof closeReasonText | undefined;
  focusAfter: () => HTMLElement | true;
  pending: boolean;
  error: string | undefined;
  onSubmit: (note: string, reason: string) => void;
}) {
  const id = useId();
  const [note, setNote] = useState("");
  const [reason, setReason] = useState<string>(proposed);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending) onSubmit(note, reason);
  };
  return (
    <DialogContent finalFocus={focusAfter}>
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {look.reason && (
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
            <NativeSelect
              id={`${id}-reason`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {Object.entries(closeReasonText).map(([value, text]) => (
                <NativeSelectOption key={value} value={value}>
                  {text}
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
            maxLength={1000}
            required
          />
        </Field>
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
