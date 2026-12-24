import {
  type Asset,
  type Attempt,
  type Evidence,
  type Missing,
  type Report,
} from "@usetarsee/contract/client";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { EventList } from "@usetarsee/ui/event-list";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { captureText, confirmText } from "@usetarsee/ui/text";
import { Timeline } from "@usetarsee/ui/timeline";
import { CircleAlert } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Actions } from "../../components/actions.tsx";
import { FocusKeeper, keepFocus, Notice, Visuals } from "../../components/asset.tsx";
import { Claims, Unfinished, useRecording } from "../../components/recording.tsx";
import {
  gapsIn,
  missingFrames,
  type NameOf,
  namesIn,
  STATUS,
  Verdict,
} from "../../components/report-view.tsx";
import { When } from "../../components/when.tsx";
import { captureQuery, openReport, reportQuery } from "../../lib/queries.ts";

/** Where QA compares and has the last word. The address names the attempt, so it cannot change under them. */
export const Route = createFileRoute("/_app/reports/$reportId_/check")({
  validateSearch: ({ attempt }: Record<string, unknown>): { attempt?: number } =>
    Number.isInteger(attempt) ? { attempt: attempt as number } : {},
  loaderDeps: ({ search }) => search,
  loader: async ({ context, params, deps }) => {
    const { report, untrusted } = await openReport(context.queryClient, params.reportId);
    const latest = untrusted.attempts.at(-1);
    if (!latest) throw notFound();
    if (deps.attempt === undefined) {
      throw redirect({
        to: "/reports/$reportId/check",
        params,
        search: { attempt: latest.number },
        replace: true,
      });
    }
    if (!untrusted.attempts.some(({ number }) => number === deps.attempt)) throw notFound();
    return { number: report.number };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Check #${loaderData.number} · usetarsee` : "usetarsee" }],
  }),
  component: CheckPage,
});

function CheckPage() {
  const { reportId } = Route.useParams();
  const { attempt } = Route.useSearch();
  const { data } = useSuspenseQuery(reportQuery(reportId));
  const seen = data.untrusted.attempts.find(({ number }) => number === attempt);
  // Another attempt has other recordings, so nothing may stay from the one before.
  return seen && <Check key={`${reportId} ${seen.number}`} data={data} attempt={seen} />;
}

function Check({ data, attempt }: { data: Report; attempt: Attempt }) {
  const { report, untrusted } = data;
  const { me } = Route.useRouteContext();
  const nameOf = namesIn(untrusted.people, me.person.id);
  const latest = untrusted.attempts.at(-1);
  const isWaiting = report.status === "fix_ready" && latest?.number === attempt.number;
  const mayAnswer = isWaiting && report.possible_actions.includes("confirm");

  const sides = [
    data.capture,
    ...(["before", "after"] as const).map((side) => {
      const evidence = attempt.handover[side];
      return evidence.kind === "capture"
        ? data.other_captures.find(({ id }) => id === evidence.capture_id)
        : undefined;
    }),
  ];
  const lengths = sides.flatMap((capture) => capture?.assets.find(isPlayable)?.duration_ms ?? []);
  const { after } = attempt.handover;
  /** Old proof says nothing about a new fix. */
  const shown = idsOf(after);
  const earlier = untrusted.attempts.filter(
    ({ number, handover }) =>
      number < attempt.number && idsOf(handover.after).some((id) => shown.includes(id)),
  );
  const showedAll = earlier.find(({ handover }) =>
    shown.every((id) => idsOf(handover.after).includes(id)),
  );
  const usedBefore = showedAll ?? earlier[0];
  const recheck = attempt.verdict?.recheck_capture_id;
  const [jump, setJump] = useState<Jump>();

  return (
    <article className="space-y-6">
      <header className="space-y-3">
        <Link
          to="/reports/$reportId"
          params={{ reportId: report.id }}
          className="text-link text-sm underline"
        >
          Back to the report
        </Link>
        <h1 className="text-3xl leading-tight font-bold">{confirmText.title}</h1>
        <p className="text-lg wrap-anywhere">
          <span className="text-muted-foreground">#{report.number}</span> {untrusted.qa.title}
        </p>
        <p id={STATUS} tabIndex={-1} className="flex w-fit flex-wrap items-center gap-3 text-sm">
          <ReportStatus status={report.status} viaToken={report.assignee?.via_token} />
          <span>
            Attempt {attempt.number} by {nameOf(attempt.fixer.member)}
            {attempt.fixer.via_token && ", through the CLI"}
          </span>
        </p>
      </header>

      <Card>
        <CardContent className="space-y-5">
          <Claims qa={untrusted.qa} />
          <Handover attempt={attempt} nameOf={nameOf} />
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Side title={confirmText.original}>
          <Recorded report={data} label={confirmText.original} jump={jump} />
        </Side>
        {(["before", "after"] as const).map((side) => (
          <Side key={side} title={confirmText[side]}>
            {side === "after" && usedBefore && (
              <p className="font-bold">
                Attempt {usedBefore.number} already showed {showedAll ? "this" : "some of this"}.
              </p>
            )}
            <EvidenceView
              data={data}
              evidence={attempt.handover[side]}
              label={confirmText[side]}
              jump={jump}
            />
          </Side>
        ))}
      </div>

      {recheck && (
        <Side title="Recorded again for the answer">
          <EvidenceView
            data={data}
            evidence={{ kind: "capture", capture_id: recheck }}
            label="Recorded again"
            jump={undefined}
          />
        </Side>
      )}

      {lengths.length > 1 && (
        <section aria-labelledby="all-videos" className="flex flex-wrap items-center gap-x-6">
          <h2 id="all-videos" className="font-bold">
            Move the recordings together
          </h2>
          <Timeline
            className="min-w-0 flex-[1_1_20rem]"
            moments={[]}
            durationMs={Math.max(...lengths)}
            valueMs={jump?.toMs ?? 0}
            onChange={(toMs) => setJump({ toMs })}
          />
        </section>
      )}

      <Card className={mayAnswer ? "ring-primary ring-2" : undefined}>
        <CardHeader>
          <CardTitle level={2}>{mayAnswer ? "You have the last word" : "The answer"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-base">
          {attempt.verdict && <Verdict verdict={attempt.verdict} nameOf={nameOf} />}
          {isWaiting && !mayAnswer && <p>Someone with the QA role answers this in the web app.</p>}
          {mayAnswer && report.reporter !== me.person.id && (
            <p>
              {nameOf(report.reporter, true)} reported this bug and should answer first. Answer for
              them if they are away.
            </p>
          )}
          {/* Stays after a refusal, because its message says what happened. */}
          <Actions
            report={data}
            attempt={attempt.number}
            only={mayAnswer ? ["confirm", "still_broken", "cannot_check"] : []}
          />
          {mayAnswer && <p className="text-muted-foreground text-sm">{confirmText.otherBug}</p>}
          {latest && latest.number !== attempt.number && (
            <p>
              This is an earlier attempt.{" "}
              <Link
                to="/reports/$reportId/check"
                params={{ reportId: report.id }}
                search={{ attempt: latest.number }}
                className="text-link underline"
              >
                Look at attempt {latest.number}
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    </article>
  );
}

const Side = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card size="sm" className="min-w-0">
    <CardHeader>
      <CardTitle level={2}>{title}</CardTitle>
    </CardHeader>
    <CardContent>
      <FocusKeeper>{children}</FocusKeeper>
    </CardContent>
  </Card>
);

/** What the fixer says about their work. The links come from them, so each shows where it leads. */
function Handover({ attempt, nameOf }: { attempt: Attempt; nameOf: NameOf }) {
  const { note, commit, pull_request_url, test_url, test } = attempt.handover;
  const facts: [string, ReactNode][] = [
    [`${nameOf(attempt.fixer.member, true)} wrote`, note],
    ["Try it here", test_url && <OutsideLink url={test_url} />],
    ["Pull request", pull_request_url && <OutsideLink url={pull_request_url} />],
    ["Commit", commit && <code className="font-mono">{commit}</code>],
  ];
  return (
    <dl className="grid gap-4 border-t pt-5 text-base sm:grid-cols-2">
      {facts.map(
        ([name, value]) =>
          value && (
            <div key={name} className="min-w-0">
              <dt className="font-bold">{name}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ),
      )}
      {test && (
        <div className="min-w-0 space-y-1 sm:col-span-2">
          <dt className="font-bold">{confirmText.test}</dt>
          <dd className="wrap-anywhere">“{test.checks}”</dd>
          <dd>
            It failed {test.failed_before} of {test.failed_before} times before the fix and passed{" "}
            {test.passed_after} of {test.passed_after} times after it.
          </dd>
          <dd className="font-mono text-sm wrap-anywhere">{test.path}</dd>
          <dd className="text-muted-foreground text-sm">{confirmText.testNotChecked}</dd>
        </div>
      )}
    </dl>
  );
}

function OutsideLink({ url }: { url: string }) {
  // The server allows only these two. Checked again, because a click runs the address.
  if (!/^https?:\/\//i.test(url)) return url;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-link underline">
      {url}
    </a>
  );
}

/** A new object for each move, so that the same place twice still moves the videos. */
interface Jump {
  toMs: number;
}
const isPlayable = ({ kind, state }: Asset) => kind === "video" && state === "ready";

function EvidenceView({
  data,
  evidence,
  label,
  jump,
}: {
  data: Report;
  evidence: Evidence;
  label: string;
  jump: Jump | undefined;
}) {
  const captureId = evidence.kind === "capture" ? evidence.capture_id : "";
  const capture = useQuery({
    ...captureQuery(data.report.id, captureId),
    enabled: evidence.kind === "capture",
  });
  if (evidence.kind === "none") {
    return (
      <Notice>
        <p>{confirmText.noEvidence}</p>
        <p className="wrap-anywhere">“{evidence.reason}”</p>
      </Notice>
    );
  }
  if (evidence.kind === "files") {
    const files = data.files.filter(({ id }) => evidence.file_ids.includes(id));
    return (
      <>
        <Visuals assets={files} label={label} />
        <p className="text-muted-foreground">{confirmText.filesOnly}</p>
      </>
    );
  }
  // First, because a recording that is here stays useful when a later refresh fails.
  if (!capture.data) {
    if (!capture.isError) return <Notice>Loading…</Notice>;
    return (
      <Notice>
        <p role="alert">This recording could not load. {capture.error.message}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={(event) => {
            keepFocus(event.currentTarget);
            void capture.refetch();
          }}
        >
          Try again
        </Button>
      </Notice>
    );
  }
  return <Recorded report={capture.data} label={label} jump={jump} />;
}

const idsOf = (evidence: Evidence): readonly string[] =>
  evidence.kind === "capture"
    ? [evidence.capture_id]
    : evidence.kind === "files"
      ? evidence.file_ids
      : [];

/** Nobody has to add these, so a capture without them is whole. */
const EXTRAS = new Set<Missing["what"]>(["video", "microphone", "page_sound", "screenshot"]);

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** One capture, with what went wrong in it as words, so that three of them compare at a glance. */
function Recorded({
  report,
  label,
  jump,
}: {
  report: Report;
  label: string;
  jump: Jump | undefined;
}) {
  const recording = useRecording(report);
  const { assets } = report.capture;
  const { failed_requests, uncaught_errors } = report.summary;
  const { goTo } = recording;
  const film = assets.find(isPlayable);
  // Empty at first, because the slider can move before this recording is here.
  const seen = useRef<Jump>(undefined);
  useEffect(() => {
    if (!jump || !film || seen.current === jump) return;
    seen.current = jump;
    goTo((film.start_ms ?? 0) + Math.min(jump.toMs, film.duration_ms ?? jump.toMs));
  }, [jump, film, goTo]);
  const wrong = [
    failed_requests && many(failed_requests, "failed request"),
    uncaught_errors && many(uncaught_errors, "uncaught error"),
  ].filter(Boolean);
  const missing = report.missing.filter(
    ({ what, why }) => why !== "never_collected" && !(why === "not_recorded" && EXTRAS.has(what)),
  );
  const { url, missing_frames } = report.untrusted.page;
  const gaps = [...gapsIn(missing), ...missingFrames(missing_frames)];
  return (
    <>
      <p className="text-muted-foreground text-sm wrap-anywhere">
        Recorded <When at={report.capture.captured_at} /> on {url}
      </p>
      {assets.length > 0 ? (
        <Visuals assets={assets} label={label} video={recording.video} />
      ) : (
        <Notice>
          {recording.recorded ? "Recorded without a picture or video." : "No picture."}
        </Notice>
      )}
      {recording.recorded ? (
        <>
          <p className={wrong.length > 0 ? "text-destructive flex gap-2 font-bold" : undefined}>
            {wrong.length > 0 && <CircleAlert aria-hidden className="size-5 shrink-0" />}
            {wrong.length > 0
              ? wrong.join(" and ")
              : gaps.length > 0
                ? "Nothing failed in what is here, but parts are missing."
                : "No failed requests or uncaught errors."}
          </p>
          <details>
            <summary className="cursor-pointer font-bold">Events ({recording.total})</summary>
            <EventList
              className="mt-2 max-h-80 overflow-y-auto"
              moments={recording.moments}
              selected={recording.selected?.key}
              onSelect={(moment) => recording.goTo(moment.atMs, moment.key)}
            />
            <Unfinished recording={recording} />
          </details>
        </>
      ) : (
        <p>{captureText.notRecorded}: clicks, requests and console messages.</p>
      )}
      {gaps.length > 0 && (
        <ul className="list-disc pl-5 wrap-anywhere">
          {gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      )}
    </>
  );
}
