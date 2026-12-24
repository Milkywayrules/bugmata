import { MAX_FILES, MIN_TEST_RUNS, visibleText } from "@usetarsee/contract";
import {
  actOnReport,
  ApiError,
  type CaptureInfo,
  type Evidence,
  type Handover,
  type Report,
} from "@usetarsee/contract/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent } from "@usetarsee/ui/card";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { NativeSelect, NativeSelectOption } from "@usetarsee/ui/native-select";
import { actionText, confirmText, doneText } from "@usetarsee/ui/text";
import { Textarea } from "@usetarsee/ui/textarea";
import { toast } from "@usetarsee/ui/toast";
import { type ReactNode, useId, useRef, useState } from "react";
import { Claims } from "../../components/recording.tsx";
import { findStatus, type NameOf, namesIn } from "../../components/report-view.tsx";
import { formatWhen } from "../../components/when.tsx";
import { openReport, reportQuery } from "../../lib/queries.ts";
import { ACCEPTED, checkFiles, uploadFiles } from "../../lib/upload.ts";
import { useAction } from "../../lib/action.ts";

export const Route = createFileRoute("/_app/reports/$reportId_/hand-over")({
  loader: async ({ context, params }) => {
    const { report } = await openReport(context.queryClient, params.reportId);
    return { number: report.number };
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
  const mayHandOver = report.possible_actions.includes("hand_over");
  const [started, setStarted] = useState(mayHandOver);
  if (mayHandOver && !started) setStarted(true);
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
      {started ? (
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

const FIELDS = {
  note: "What did you change?",
  test_url: "Place to try it",
  pull_request_url: "Pull request",
  commit: "Commit",
  "test.path": "Where is the test?",
  "test.checks": "What does it check?",
  "test.failed_before": "Runs before the fix",
  "test.passed_after": "Runs after the fix",
};
const NO_TEST = { path: "", checks: "", failed_before: "", passed_after: "" };
/** The form has two addresses, so the server's "Invalid URL" alone does not help. */
function fieldName(path: string): string {
  const field = Object.entries(FIELDS).find(([name]) => path.endsWith(name));
  return field ? `${field[1]}: ` : "";
}

const TITLES: Record<Side, string> = { before: confirmText.before, after: confirmText.after };

/** The server may have done what we asked, although no answer of its own came back. */
const gotNoAnswer = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === 0 || error.status >= 500 || error.code === "unexpected_answer");

/** Nobody could find out whether the server took a try. The cause is what stopped the last one. */
class Unknown extends Error {}
/** The report has a new fix from this person, but not the one in the form. */
class OtherFixArrived extends Error {}

/** What the form said in one try, and what went to the server. */
interface Try {
  text: string;
  files: File[];
  sent?: Handover;
}
const isSameForm = (one: Try, other: Try) =>
  one.text === other.text &&
  one.files.length === other.files.length &&
  one.files.every((file, index) => file === other.files[index]);

// The server replaces hidden characters, trims texts and writes addresses in one way.
const plainText = (text: string) => visibleText(text).trim();
const plainAddress = (url = "") => URL.parse(url)?.href ?? url;
const plainEvidence = (evidence: Evidence) =>
  evidence.kind === "none"
    ? [plainText(evidence.reason)]
    : evidence.kind === "capture"
      ? [evidence.capture_id]
      : evidence.file_ids;
const plainHandover = (one: Handover) =>
  JSON.stringify([
    plainText(one.note),
    one.commit,
    plainAddress(one.test_url),
    plainAddress(one.pull_request_url),
    [one.before, one.after].map((evidence) => [evidence.kind, plainEvidence(evidence)]),
    one.test && [
      plainText(one.test.path),
      plainText(one.test.checks),
      one.test.failed_before,
      one.test.passed_after,
    ],
  ]);

/** Why the server or the page said no, with the names of the fields. */
const Reason = ({ error }: { error: Error }) => (
  <>
    <p>{error.message}</p>
    {error instanceof ApiError &&
      error.fields.map(({ path, message }) => (
        <p key={path}>
          {fieldName(path)}
          {message}
        </p>
      ))}
  </>
);

function HandOverForm({ data }: { data: Report }) {
  const id = useId();
  const router = useRouter();
  const client = useQueryClient();
  const reportId = data.report.id;
  const [note, setNote] = useState("");
  const [testUrl, setTestUrl] = useState("");
  const [pullRequest, setPullRequest] = useState("");
  const [commit, setCommit] = useState("");
  const [hasTest, setHasTest] = useState(false);
  const [test, setTest] = useState(NO_TEST);
  const { me } = Route.useRouteContext();
  const [attemptsAtStart] = useState(data.untrusted.attempts.length);
  const capturesFor = (side: Side) =>
    data.other_captures
      .filter(({ role, assets }) => role === side && assets.every(({ state }) => state === "ready"))
      .toReversed();
  /** The attempt that showed this recording as its result. It says nothing about a newer fix. */
  const shownBy = (captureId: string) =>
    data.untrusted.attempts.find(
      ({ handover: { after } }) => after.kind === "capture" && after.capture_id === captureId,
    )?.number;
  const [changes, setChanges] = useState<Record<Side, Partial<Proof>>>({ before: {}, after: {} });
  /** What the person chose. Until then the newest recording, which can arrive while this is open. */
  const proofOf = (side: Side): Proof => {
    const captures = capturesFor(side);
    // Not one of somebody else, because it goes out under the name of this person.
    const fresh = captures.find(
      (capture) => capture.by === me.person.id && shownBy(capture.id) === undefined,
    );
    return {
      kind: fresh ? "capture" : "files",
      files: [],
      captureId: (fresh ?? captures[0])?.id ?? "",
      reason: "",
      ...changes[side],
    };
  };
  const proofs = { before: proofOf("before"), after: proofOf("after") };
  const form = useRef<HTMLFormElement>(null);
  /** Tries without an answer. Each may have arrived, or may still be on its way. */
  const unanswered = useRef<Try[]>([]);
  const [checking, setChecking] = useState(false);

  const handOver = async (current: Try) => {
    if (!testUrl.trim() && !pullRequest.trim() && !commit.trim()) {
      throw new Error("Add a place to try it, a pull request or a commit.");
    }
    for (const side of ["before", "after"] as const) {
      const { kind, files } = proofs[side];
      if (kind !== "files") continue;
      if (files.length === 0) {
        throw new Error(`${TITLES[side]}: choose a file, or say why there is none.`);
      }
      // Both sides, before anything is sent.
      // oxlint-disable-next-line no-await-in-loop
      await checkFiles(files);
    }
    // A second try sends what the first one did, also when a new recording arrives.
    setChanges(proofs);
    const evidenceOf = async (side: Side): Promise<Evidence> => {
      const { kind, files, captureId, reason } = proofs[side];
      if (kind === "none") return { kind, reason };
      if (kind === "capture") return { kind, capture_id: captureId };
      return { kind, file_ids: await uploadFiles(reportId, files) };
    };
    const before = await evidenceOf("before");
    const after = await evidenceOf("after");
    const sent: Handover = {
      note,
      ...(testUrl.trim() && { test_url: testUrl.trim() }),
      ...(pullRequest.trim() && { pull_request_url: pullRequest.trim() }),
      ...(commit.trim() && { commit: commit.trim().toLowerCase() }),
      before,
      after,
      ...(hasTest && {
        test: {
          path: test.path,
          checks: test.checks,
          failed_before: Number(test.failed_before),
          passed_after: Number(test.passed_after),
        },
      }),
    };
    try {
      await actOnReport(reportId, { action: "hand_over", handover: sent });
    } catch (error) {
      if (gotNoAnswer(error)) unanswered.current.push({ ...current, sent });
      throw error;
    }
  };

  /** Whether the report has what the form says now, another new fix from this person, or neither. */
  const lookAtReport = async (current: Try) => {
    // A question that already runs may have read the report before the fix arrived.
    await client.cancelQueries({ queryKey: ["report", reportId], exact: true });
    const now = await client.fetchQuery({ ...reportQuery(reportId), staleTime: 0 });
    // A fix that QA turned down is not the one that waits for them now.
    const mine = now.untrusted.attempts.filter(
      ({ number, fixer, verdict }) =>
        number > attemptsAtStart &&
        fixer.member === me.person.id &&
        (!verdict || verdict.result === "fixed"),
    );
    if (mine.length === 0) return "nothing";
    const sent = unanswered.current.find((one) => isSameForm(one, current))?.sent;
    return sent && mine.some(({ handover }) => plainHandover(sent) === plainHandover(handover))
      ? "this"
      : "other";
  };

  const send = useAction({
    mutationFn: async () => {
      const { before, after } = proofs;
      const current: Try = {
        text: JSON.stringify([
          [note, testUrl, pullRequest, commit.toLowerCase()].map((text) => text.trim()),
          [before, after].map(({ kind, captureId, reason }) => [kind, captureId, reason.trim()]),
          hasTest && Object.values(test).map((text) => text.trim()),
        ]),
        files: [...before.files, ...after.files],
      };
      try {
        await handOver(current);
      } catch (error) {
        // Whatever stopped this try, one before it may have arrived. The server then refuses more.
        if (unanswered.current.length === 0) throw error;
        // With a bad connection this takes a while, so the page says what it waits for.
        setChecking(true);
        const found = await lookAtReport(current).catch(() => {
          throw new Unknown("", { cause: error });
        });
        if (found === "nothing") throw error;
        if (found === "other") throw new OtherFixArrived();
      }
    },
    onSettled: () => {
      setChecking(false);
      // Not awaited. With a bad connection, the person would wait even longer for the message.
      void client.invalidateQueries({ queryKey: ["report", reportId] });
      void client.invalidateQueries({ queryKey: ["reports", data.report.project_id] });
    },
    onSuccess: async () => {
      toast.add({ title: doneText.hand_over });
      // The person went somewhere else while the files were on their way.
      if (!form.current) return;
      await router.navigate({ to: "/reports/$reportId", params: { reportId } });
      findStatus()?.focus();
    },
  });

  return (
    <form
      ref={form}
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (send.isPending) return;
        send.mutate();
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
          shownBy={shownBy}
          nameOf={namesIn(data.untrusted.people, me.person.id)}
          proof={proofs[side]}
          onChange={(change) =>
            setChanges((now) => ({ ...now, [side]: { ...now[side], ...change } }))
          }
        />
      ))}

      <Card>
        <CardContent>
          <FieldSet className="gap-4">
            <FieldLegend>{confirmText.test}</FieldLegend>
            <FieldDescription>
              Optional. Only a test that failed every time without your fix, and passed every time
              with it. Leave out private data, such as names and email addresses.
            </FieldDescription>
            <label className="flex min-h-8 items-center gap-3">
              <input
                type="checkbox"
                className="accent-foreground size-5 shrink-0"
                checked={hasTest}
                onChange={(event) => setHasTest(event.target.checked)}
              />
              I have a test like that
            </label>
            {hasTest && (
              <>
                {(["checks", "path"] as const).map((name) => (
                  <Field key={name}>
                    <FieldLabel htmlFor={`${id}-${name}`}>{FIELDS[`test.${name}`]}</FieldLabel>
                    <Input
                      id={`${id}-${name}`}
                      className={name === "path" ? "font-mono" : undefined}
                      placeholder={name === "path" ? "e2e/orders.spec.ts" : undefined}
                      value={test[name]}
                      onChange={(event) => setTest({ ...test, [name]: event.target.value })}
                      pattern=".*\S.*"
                      title="At least one letter"
                      maxLength={300}
                      required
                    />
                  </Field>
                ))}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(["failed_before", "passed_after"] as const).map((name) => (
                    <Field key={name}>
                      <FieldLabel htmlFor={`${id}-${name}`}>{FIELDS[`test.${name}`]}</FieldLabel>
                      <Input
                        id={`${id}-${name}`}
                        type="number"
                        min={MIN_TEST_RUNS}
                        max={1000}
                        value={test[name]}
                        onChange={(event) => setTest({ ...test, [name]: event.target.value })}
                        required
                        aria-describedby={`${id}-${name}-help`}
                      />
                      <FieldDescription id={`${id}-${name}-help`}>
                        {name === "failed_before" ? "All of them failed." : "All of them passed."}{" "}
                        At least {MIN_TEST_RUNS}.
                      </FieldDescription>
                    </Field>
                  ))}
                </div>
              </>
            )}
          </FieldSet>
        </CardContent>
      </Card>

      {send.error instanceof Unknown && (
        <Alert variant="destructive">
          <AlertTitle>We don't know if your fix arrived</AlertTitle>
          <AlertDescription>
            {send.error.cause instanceof Error && !gotNoAnswer(send.error.cause) && (
              <Reason error={send.error.cause} />
            )}
            <p>
              The connection got lost before the server answered. Try again when it is back. If your
              fix did arrive, it is not handed over twice.
            </p>
          </AlertDescription>
        </Alert>
      )}
      {send.error instanceof OtherFixArrived && (
        <Alert>
          <AlertTitle>A fix from you had already arrived</AlertTitle>
          <AlertDescription>
            <p>
              It is not the same as what this form says now, and this form was not handed over.{" "}
              <Link to="/reports/$reportId" params={{ reportId }} className="underline">
                See what arrived
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}
      {send.error && !(send.error instanceof Unknown || send.error instanceof OtherFixArrived) && (
        <Alert variant="destructive">
          <AlertTitle>
            {gotNoAnswer(send.error) ? "It has not arrived so far" : "It was not handed over"}
          </AlertTitle>
          <AlertDescription>
            <Reason error={send.error} />
          </AlertDescription>
        </Alert>
      )}
      <output className="block empty:sr-only">
        {checking && "The connection got lost. Checking whether your fix arrived…"}
      </output>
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
  shownBy,
  nameOf,
  proof,
  onChange,
}: {
  title: string;
  help: string;
  captures: CaptureInfo[];
  shownBy: (captureId: string) => number | undefined;
  nameOf: NameOf;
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
                    {formatWhen(capture.captured_at)} by {nameOf(capture.by)}
                    {shownBy(capture.id) !== undefined &&
                      `, shown for attempt ${shownBy(capture.id)}`}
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
                onChange={(event) =>
                  onChange({ kind: "files", files: [...(event.target.files ?? [])] })
                }
              />
              <FieldDescription id={`${id}-files-help`}>
                PNG, JPEG, WebP, MP4 or WebM, up to {MAX_FILES}. We don't clean these files, so look
                for passwords and private data first. A photo can also hold the place where it was
                taken.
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
