import { MAX_FILES } from "@usetarsee/contract";
import {
  actOnReport,
  ApiError,
  type CaptureInfo,
  type Evidence,
  type Report,
} from "@usetarsee/contract/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent } from "@usetarsee/ui/card";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { NativeSelect, NativeSelectOption } from "@usetarsee/ui/native-select";
import { actionText, confirmText, doneText } from "@usetarsee/ui/text";
import { Textarea } from "@usetarsee/ui/textarea";
import { toast } from "@usetarsee/ui/toast";
import { type ReactNode, useId, useState } from "react";
import { Claims } from "../../components/recording.tsx";
import { findStatus } from "../../components/report-view.tsx";
import { formatWhen } from "../../components/when.tsx";
import { reportQuery } from "../../lib/queries.ts";
import { ACCEPTED, uploadFiles } from "../../lib/upload.ts";

export const Route = createFileRoute("/_app/reports/$reportId_/hand-over")({
  loader: async ({ context, params }) => {
    try {
      const { report } = await context.queryClient.fetchQuery(reportQuery(params.reportId));
      return { number: report.number };
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Hand over #${loaderData.number} · usetarsee` : "usetarsee" }],
  }),
  component: HandOverPage,
});

type Side = "before" | "after";
interface Proof {
  kind: Evidence["kind"];
  files: File[];
  captureId: string;
  reason: string;
}

function HandOverPage() {
  const { reportId } = Route.useParams();
  const { data } = useSuspenseQuery(reportQuery(reportId));
  const { report, untrusted } = data;
  // Someone else may take the report away meanwhile. The form stays, so that no text is lost.
  const [mayStart] = useState(() => report.possible_actions.includes("hand_over"));
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-3">
        <Link to="/reports/$reportId" params={{ reportId }} className="text-link text-sm underline">
          Back to the report
        </Link>
        <h1 className="text-3xl leading-tight font-bold">{actionText.hand_over}</h1>
        <p className="text-lg wrap-anywhere">
          <span className="text-muted-foreground">#{report.number}</span> {untrusted.qa.title}
        </p>
      </header>
      {mayStart ? (
        <>
          <Claims qa={untrusted.qa} />
          <HandOverForm key={reportId} data={data} />
        </>
      ) : (
        <p>Only the person who is fixing this report can hand it over. Take it first.</p>
      )}
    </div>
  );
}

const TITLES: Record<Side, string> = { before: confirmText.before, after: confirmText.after };

function HandOverForm({ data }: { data: Report }) {
  const id = useId();
  const router = useRouter();
  const client = useQueryClient();
  const reportId = data.report.id;
  const [note, setNote] = useState("");
  const [testUrl, setTestUrl] = useState("");
  const [pullRequest, setPullRequest] = useState("");
  const [commit, setCommit] = useState("");
  const capturesFor = (side: Side) =>
    data.other_captures
      .filter(({ role, assets }) => role === side && assets.every(({ state }) => state === "ready"))
      .toReversed();
  const start = (side: Side): Proof => {
    const newest = capturesFor(side)[0];
    return {
      kind: newest ? "capture" : "files",
      files: [],
      captureId: newest?.id ?? "",
      reason: "",
    };
  };
  const [proofs, setProofs] = useState(() => ({ before: start("before"), after: start("after") }));

  const send = useMutation({
    mutationFn: async () => {
      if (!testUrl.trim() && !pullRequest.trim() && !commit.trim()) {
        throw new Error("Add a place to try it, a pull request or a commit.");
      }
      const evidenceOf = async (side: Side): Promise<Evidence> => {
        const { kind, files, captureId, reason } = proofs[side];
        if (kind === "none") return { kind, reason };
        if (kind === "capture") return { kind, capture_id: captureId };
        if (files.length === 0) {
          throw new Error(`${TITLES[side]}: choose a file, or say why there is none.`);
        }
        if (files.length > MAX_FILES) {
          throw new Error(`${TITLES[side]}: at most ${MAX_FILES} files fit.`);
        }
        return { kind, file_ids: await uploadFiles(reportId, files) };
      };
      const before = await evidenceOf("before");
      const after = await evidenceOf("after");
      await actOnReport(reportId, {
        action: "hand_over",
        handover: {
          note,
          ...(testUrl.trim() && { test_url: testUrl.trim() }),
          ...(pullRequest.trim() && { pull_request_url: pullRequest.trim() }),
          ...(commit.trim() && { commit: commit.trim().toLowerCase() }),
          before,
          after,
        },
      });
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["report", reportId] }),
        client.invalidateQueries({ queryKey: ["reports", data.report.project_id] }),
      ]),
    onSuccess: async () => {
      toast.add({ title: doneText.hand_over });
      await router.navigate({ to: "/reports/$reportId", params: { reportId } });
      findStatus()?.focus();
    },
  });

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!send.isPending) send.mutate();
      }}
    >
      <Card>
        <CardContent className="space-y-5">
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>What did you change?</FieldLabel>
            <Textarea
              id={`${id}-note`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
              required
              aria-describedby={`${id}-note-help`}
            />
            <FieldDescription id={`${id}-note-help`}>
              One line for QA, without words from the code.
            </FieldDescription>
          </Field>
          <FieldSet className="gap-5">
            <FieldLegend>Where is the fix?</FieldLegend>
            <FieldDescription>Fill in at least one.</FieldDescription>
            <Field>
              <FieldLabel htmlFor={`${id}-test`}>Place to try it</FieldLabel>
              <Input
                id={`${id}-test`}
                type="url"
                placeholder="https://"
                value={testUrl}
                onChange={(event) => setTestUrl(event.target.value)}
                maxLength={2000}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-pull`}>Pull request</FieldLabel>
              <Input
                id={`${id}-pull`}
                type="url"
                placeholder="https://"
                value={pullRequest}
                onChange={(event) => setPullRequest(event.target.value)}
                maxLength={500}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-commit`}>Commit</FieldLabel>
              <Input
                id={`${id}-commit`}
                className="font-mono"
                value={commit}
                onChange={(event) => setCommit(event.target.value)}
                pattern="\s*[0-9a-fA-F]{7,64}\s*"
                title="7 to 64 letters and digits, such as 4f2c9ab"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          </FieldSet>
        </CardContent>
      </Card>

      {(["before", "after"] as const).map((side) => (
        <ProofFields
          key={side}
          title={TITLES[side]}
          help={
            side === "before"
              ? "Show the bug once more, on the version without your fix."
              : "Show the same steps with your fix."
          }
          captures={capturesFor(side)}
          proof={proofs[side]}
          onChange={(change) =>
            setProofs((now) => ({ ...now, [side]: { ...now[side], ...change } }))
          }
        />
      ))}

      {send.isError && (
        <Alert variant="destructive">
          <AlertTitle>It was not handed over</AlertTitle>
          <AlertDescription>
            <p>{send.error.message}</p>
            {send.error instanceof ApiError &&
              send.error.fields.map(({ path, message }) => <p key={path}>{message}</p>)}
          </AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" disabled={send.isPending} focusableWhenDisabled>
        {send.isPending ? "Sending…" : actionText.hand_over}
      </Button>
    </form>
  );
}

function ProofFields({
  title,
  help,
  captures,
  proof,
  onChange,
}: {
  title: string;
  help: string;
  captures: CaptureInfo[];
  proof: Proof;
  onChange: (change: Partial<Proof>) => void;
}) {
  const id = useId();
  const choice = (kind: Proof["kind"], label: ReactNode) => (
    <label className="flex min-h-8 items-center gap-3">
      <input
        type="radio"
        name={id}
        className="accent-foreground size-5 shrink-0"
        checked={proof.kind === kind}
        onChange={() => onChange({ kind })}
      />
      {label}
    </label>
  );
  return (
    <Card>
      <CardContent>
        <FieldSet className="gap-4">
          <FieldLegend>{title}</FieldLegend>
          <FieldDescription>{help}</FieldDescription>
          <div className="space-y-1">
            {captures.length > 0 && choice("capture", "Use a recording from the extension")}
            {choice("files", "Attach pictures or video")}
            {choice("none", "I can't show it")}
          </div>
          {proof.kind === "capture" && (
            <Field>
              <FieldLabel htmlFor={`${id}-capture`}>Recording</FieldLabel>
              <NativeSelect
                id={`${id}-capture`}
                value={proof.captureId}
                onChange={(event) => onChange({ captureId: event.target.value })}
              >
                {captures.map((capture) => (
                  <NativeSelectOption key={capture.id} value={capture.id}>
                    {formatWhen(capture.captured_at)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          {proof.kind === "files" && (
            <Field>
              <FieldLabel htmlFor={`${id}-files`}>Files</FieldLabel>
              <Input
                id={`${id}-files`}
                type="file"
                multiple
                accept={ACCEPTED}
                required={proof.files.length === 0}
                aria-describedby={`${id}-files-help`}
                onChange={(event) => onChange({ files: [...(event.target.files ?? [])] })}
              />
              <FieldDescription id={`${id}-files-help`}>
                PNG, JPEG, WebP, MP4 or WebM, up to {MAX_FILES}. We don't clean these files, so look
                for passwords and private data first.
              </FieldDescription>
              {proof.files.length > 0 && (
                <ul className="list-disc pl-5 wrap-anywhere">
                  {proof.files.map((file) => (
                    <li key={`${file.name} ${file.size}`}>{file.name}</li>
                  ))}
                </ul>
              )}
            </Field>
          )}
          {proof.kind === "none" && (
            <Field>
              <FieldLabel htmlFor={`${id}-reason`}>Why not?</FieldLabel>
              <Textarea
                id={`${id}-reason`}
                value={proof.reason}
                onChange={(event) => onChange({ reason: event.target.value })}
                maxLength={1000}
                required
              />
            </Field>
          )}
        </FieldSet>
      </CardContent>
    </Card>
  );
}
