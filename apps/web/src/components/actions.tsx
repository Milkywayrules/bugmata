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
import { Textarea } from "@usetarsee/ui/textarea";
import { type FormEvent, useId, useRef, useState } from "react";

type Name = Action["action"];
interface Look {
  label: string;
  /** The question for actions that need a line of text. */
  ask?: string;
  /** Whether the person also picks a reason to close. */
  reason?: boolean;
}

export const CLOSE_REASONS = {
  not_a_bug: "Not a bug",
  duplicate: "Duplicate",
  wont_fix: "Won\u2019t fix",
};

const VERDICTS: readonly Name[] = ["confirm", "still_broken", "cannot_check"];

// Assigning and handing over need forms of their own, which are not built yet.
const LOOK: Partial<Record<Name, Look>> = {
  accept: { label: "Accept" },
  allow_attempt: { label: "Allow one more attempt" },
  hand_back: { label: "Hand back", ask: "Why do you hand it back?" },
  confirm: { label: "Fixed" },
  still_broken: { label: "Still broken", ask: "What did you see?" },
  cannot_check: { label: "Cannot check", ask: "What stopped you?" },
  close: { label: "Close report", ask: "Why is there nothing to fix?", reason: true },
  decline_close: { label: "Keep it open", ask: "Why is this a bug?" },
  reopen: { label: "Reopen", ask: "Why do you open it again?" },
};

/** What this person may do now. The server decides, and this only shows it. */
export function Actions({ report }: { report: Report }) {
  const client = useQueryClient();
  // Holds the attempt that was on screen when the form opened. The report behind
  // it can change, and a verdict must not land on an attempt that QA did not see.
  const [asking, setAsking] = useState<{ name: Name; attempt: number | undefined }>();
  const attempt = report.untrusted.attempts.at(-1)?.number;
  const result = useRef<HTMLOutputElement>(null);
  const done = useRef(false);
  const act = useMutation({
    mutationFn: async (action: Action) => {
      await actOnReport(report.report.id, action);
      return { action: action.action };
    },
    onMutate: () => {
      done.current = false;
    },
    onSuccess: () => {
      done.current = true;
      setAsking(undefined);
      result.current?.focus();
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
  const names = report.report.possible_actions.filter((name) => LOOK[name]);
  const look = asking && LOOK[asking.name];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {names.map((name, index) => (
          <Button
            key={name}
            variant={index === 0 ? "default" : "outline"}
            disabled={act.isPending}
            onClick={() => {
              act.reset();
              if (LOOK[name]?.ask) setAsking({ name, attempt });
              else run(name, attempt);
            }}
          >
            {LOOK[name]?.label}
          </Button>
        ))}
      </div>
      {/* The button that was pressed often goes away, so the focus moves here. */}
      <output ref={result} tabIndex={-1} className="block text-sm">
        {act.isSuccess && `Done: ${LOOK[act.data.action]?.label}`}
      </output>
      {act.isError && !asking && (
        <Alert variant="destructive">
          <AlertDescription>{act.error.message}</AlertDescription>
        </Alert>
      )}
      <Dialog open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && look && (
          <ReasonForm
            look={look}
            title={
              VERDICTS.includes(asking.name)
                ? `${look.label}: attempt ${asking.attempt}`
                : look.label
            }
            proposed={report.untrusted.close_proposal?.reason}
            focusAfter={() => (done.current ? result.current : true)}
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
  look,
  title,
  proposed = "not_a_bug",
  focusAfter,
  pending,
  error,
  onSubmit,
}: {
  look: Look;
  title: string;
  proposed: keyof typeof CLOSE_REASONS | undefined;
  focusAfter: () => HTMLElement | null | true;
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
              {Object.entries(CLOSE_REASONS).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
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
          <Button type="submit" disabled={pending}>
            {look.label}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
