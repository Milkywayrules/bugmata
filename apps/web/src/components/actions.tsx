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
import { type FormEvent, useId, useState } from "react";

type Name = Action["action"];
interface Look {
  label: string;
  /** The question for actions that need a line of text. */
  ask?: string;
  /** Whether the person also picks a reason to close. */
  reason?: boolean;
}

// Assigning and handing over need forms of their own, which are not built yet.
const LOOK: Partial<Record<Name, Look>> = {
  accept: { label: "Accept" },
  allow_attempt: { label: "Allow one more attempt" },
  hand_back: { label: "Hand back", ask: "Why do you hand it back?" },
  confirm: { label: "Fixed" },
  still_broken: { label: "Still broken", ask: "What did you see?" },
  cannot_check: { label: "Cannot check", ask: "What stopped you?" },
  close: { label: "Close", ask: "Why is there nothing to fix?", reason: true },
  decline_close: { label: "Keep it open", ask: "Why is this a bug?" },
  reopen: { label: "Reopen", ask: "Why do you open it again?" },
};

/** What this person may do now. The server decides, and this only shows it. */
export function Actions({ report }: { report: Report }) {
  const client = useQueryClient();
  const [asking, setAsking] = useState<Name>();
  // Names the attempt on screen, so a verdict cannot land on a newer one.
  const attempt = report.untrusted.attempts.at(-1)?.number;
  const act = useMutation({
    mutationFn: (action: Action) => actOnReport(report.report.id, action),
    onSuccess: () => setAsking(undefined),
    // Also after a refusal, because it often means that someone was faster.
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["report", report.report.id] }),
        client.invalidateQueries({ queryKey: ["reports", report.report.project_id] }),
      ]),
  });
  const run = (name: Name, more: object = {}) => {
    const verdict = name === "confirm" || name === "still_broken" || name === "cannot_check";
    act.mutate({ action: name, ...(verdict && { attempt }), ...more } as Action);
  };
  const names = report.report.possible_actions.filter((name) => LOOK[name]);
  const look = asking && LOOK[asking];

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
              if (LOOK[name]?.ask) setAsking(name);
              else run(name);
            }}
          >
            {LOOK[name]?.label}
          </Button>
        ))}
      </div>
      {act.isError && !asking && (
        <Alert variant="destructive">
          <AlertDescription>{act.error.message}</AlertDescription>
        </Alert>
      )}
      <Dialog open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && look && (
          <ReasonForm
            look={look}
            pending={act.isPending}
            error={act.error?.message}
            onSubmit={(note, reason) =>
              run(asking, {
                [asking === "hand_back" ? "reason" : "note"]: note,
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
  pending,
  error,
  onSubmit,
}: {
  look: Look;
  pending: boolean;
  error: string | undefined;
  onSubmit: (note: string, reason: string) => void;
}) {
  const id = useId();
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("not_a_bug");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending) onSubmit(note, reason);
  };
  return (
    <DialogContent>
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>{look.label}</DialogTitle>
        </DialogHeader>
        {look.reason && (
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
            <NativeSelect
              id={`${id}-reason`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              <NativeSelectOption value="not_a_bug">Not a bug</NativeSelectOption>
              <NativeSelectOption value="duplicate">Duplicate</NativeSelectOption>
              <NativeSelectOption value="wont_fix">Won&apos;t fix</NativeSelectOption>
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
