import type { Attempt, Missing, Person, Report } from "@usetarsee/contract/client";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { reportTour } from "@usetarsee/ui/report-tour";
import { blockText, closeReasonText, confirmText, doneText, fixText } from "@usetarsee/ui/text";
import { Tour, TourOffer } from "@usetarsee/ui/tour";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { closeTour, openTour, useTourMemory, useTourOpen } from "../lib/tour.ts";
import { Events, Fact, Player, useRecording } from "./recording.tsx";
import { formatWhen, When } from "./when.tsx";

export const STATUS = "report-status";
/** Where the focus goes when a pressed button goes away. */
export const findStatus = () => document.getElementById(STATUS);

/** Gives the name of a person, with a capital where our own words start a sentence. */
export type NameOf = (id: string, starts?: boolean) => string;

export const namesIn =
  (people: readonly Person[], meId?: string): NameOf =>
  (id, starts = false) => {
    if (id === meId) return starts ? "You" : "you";
    const name = people.find((person) => person.id === id)?.name;
    if (!name) return starts ? "Someone without a name" : "someone without a name";
    // Nobody may pass for the person who is looking.
    return /^\s*you\s*$/i.test(name) ? `“${name}”` : name;
  };

/**
 * One report. The sample uses it too, so it draws only what it is given, and
 * never asks the API to change anything.
 *
 * Everything under `untrusted` is drawn as plain text, never as HTML or a link.
 */
export function ReportView({
  data,
  meId,
  above,
  tools,
  fixActions,
  confirmActions,
  comparable = false,
  below,
}: {
  data: Report;
  /** The person who is looking. */
  meId?: string;
  above: ReactNode;
  /** Buttons next to the title. */
  tools?: ReactNode;
  fixActions: ReactNode;
  confirmActions: ReactNode;
  /** Whether each attempt has a page that compares it with the bug. The sample has none. */
  comparable?: boolean;
  below?: ReactNode;
}) {
  const { report, untrusted } = data;
  const { qa, attempts, close_proposal: proposal } = untrusted;
  const recording = useRecording(data);
  const touring = useTourOpen();
  const tours = useTourMemory();
  // Stays until it is answered here, so that it never goes away under a finger.
  const [offered, setOffered] = useState(tours.isNew);
  // Saved at the start, because a person can also leave the page in the middle.
  const isUnseen = touring && (tours.isNew || tours.hasChanged);
  const rememberStart = useEffectEvent(() => tours.remember({ outcome: "skipped" }));
  useEffect(() => {
    if (isUnseen) void rememberStart();
  }, [isUnseen]);
  const help = useRef<HTMLElement>(null);
  useEffect(() => {
    help.current = document.querySelector<HTMLElement>("[data-help]");
  }, []);

  const nameOf = namesIn(untrusted.people, meId);
  const latest = attempts.at(-1);

  return (
    <article className="space-y-6">
      {offered && (
        <TourOffer
          {...reportTour.offer}
          onStart={openTour}
          onDismiss={() => {
            setOffered(false);
            void tours.remember({ outcome: "skipped" });
            // The offer goes away with its button, and the tour stays in Help.
            help.current?.focus();
          }}
        />
      )}
      <header className="space-y-3">
        {above}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <h1 className="min-w-0 flex-[1_1_24rem] text-3xl leading-tight font-bold wrap-anywhere">
            <span className="text-muted-foreground">#{report.number}</span> {qa.title}
          </h1>
          {tools}
        </div>
        <p id={STATUS} tabIndex={-1} className="flex w-fit flex-wrap items-center gap-3 text-sm">
          <ReportStatus status={report.status} viaToken={report.assignee?.via_token} />
          <span>
            Reported by {nameOf(report.reporter)}, <When at={report.created_at} />
          </span>
          {report.assignee && <span>With {nameOf(report.assignee.member)}</span>}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          <Player report={data} recording={recording} />
        </div>
        {/* Comes before the details, so that a phone shows what to do first. */}
        <div className="grid min-w-0 gap-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Events recording={recording} />
          {(report.status === "open" || report.status === "in_progress") && (
            <Card data-tour="fix">
              <CardHeader>
                <CardTitle level={2}>
                  {report.status === "open"
                    ? fixText.title
                    : report.assignee?.member === meId
                      ? doneText.accept
                      : `With ${report.assignee ? nameOf(report.assignee.member) : "someone"} now`}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {report.blocked && (
                  <p>
                    <strong>{blockText[report.blocked].title}.</strong>{" "}
                    {blockText[report.blocked].text}
                  </p>
                )}
                {report.status === "open" && report.assignee && (
                  <p>Assigned to {nameOf(report.assignee.member)}. Anyone can still take it.</p>
                )}
                {report.status === "open" &&
                  report.previous_fixer &&
                  !report.assignee &&
                  !report.blocked && (
                    <p>{fixText.previousFixer(nameOf(report.previous_fixer, true))}</p>
                  )}
                {fixActions}
              </CardContent>
            </Card>
          )}
          <Card data-tour="confirm">
            <CardHeader>
              <CardTitle level={2}>{confirmText.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {proposal && (
                <p className="wrap-anywhere">
                  {nameOf(proposal.by, true)} asked to close this report.{" "}
                  {closeReasonText[proposal.reason]}: {proposal.note}
                </p>
              )}
              {report.status === "fix_ready" && latest ? (
                <>
                  <p className="wrap-anywhere">
                    Attempt {latest.number} by {nameOf(latest.fixer.member)}: {latest.handover.note}
                  </p>
                  {confirmActions}
                  <p className="text-muted-foreground text-sm">{confirmText.otherBug}</p>
                </>
              ) : (
                <>
                  {!proposal && <p>{WAITING[report.status]}</p>}
                  {confirmActions}
                </>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="grid min-w-0 gap-6">
          <Details data={data} />
          {attempts.length > 0 && (
            <Attempts
              attempts={attempts}
              nameOf={nameOf}
              reportId={comparable ? report.id : undefined}
            />
          )}
          {below}
        </div>
      </div>

      <Tour
        steps={reportTour.steps}
        open={touring}
        returnFocusTo={help}
        onEnd={(result) => {
          closeTour();
          if (result.outcome !== "unavailable") setOffered(false);
          void tours.remember(result);
        }}
      />
    </article>
  );
}

const WAITING: Record<Report["report"]["status"], string> = {
  open: confirmText.nothingYet,
  in_progress: confirmText.nothingYet,
  fix_ready: "",
  confirmed: "Yes. QA confirmed the fix.",
  closed: "This report is closed, so there is nothing to confirm.",
};

const PARTS: Record<Missing["what"], string> = {
  request_bodies: "what requests and answers contained",
  typed_values: "typed values",
  url_parameters: "values in addresses",
  page_text: "text on the page",
  worker_requests: "requests from background scripts",
  frames: "frames from other sites",
  steps: "actions",
  network: "requests",
  logs: "console messages",
  screenshot: "a screenshot",
  video: "video",
  microphone: "voice",
  page_sound: "page sound",
  older_entries: "the oldest events",
  screenshots: "screenshots",
  requests: "requests",
  sound: "sound",
};
const WHY: Record<Missing["why"], string> = {
  never_collected: "Never collected",
  not_recorded: "Not recorded",
  removed_by_qa: "Removed before it was sent",
  expired: "Expired",
  never_arrived: "The upload did not finish",
  deleted: "Deleted",
};

/** What a capture does not have, one line for each reason. */
export const gapsIn = (missing: readonly Missing[]) =>
  Object.entries(WHY).flatMap(([why, title]) => {
    const parts = missing
      .filter((item) => item.why === why)
      .map(
        ({ what, count, since }) =>
          PARTS[what] +
          (count === undefined ? "" : ` (${count})`) +
          (since ? ` since ${formatWhen(since)}` : ""),
      );
    return parts.length === 0 ? [] : [`${title}: ${parts.join(", ")}`];
  });
export const missingFrames = (frames: readonly string[]) =>
  frames.length === 0 ? [] : [`Frames that are missing: ${frames.join(", ")}`];

function Details({ data }: { data: Report }) {
  const { environment, redactions, missing } = data;
  const { page } = data.untrusted;
  const gaps = [...gapsIn(missing), ...missingFrames(page.missing_frames)];
  const hidden = redactions.inputs + redactions.urls + redactions.secrets_in_text;
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3">
          <Fact name="Page">{[page.title, page.url].filter(Boolean).join("\n")}</Fact>
          <Fact name="Browser">
            {environment.browser}
            {environment.os && ` on ${environment.os}`}, {environment.viewport.join(" × ")},{" "}
            {environment.language}, {environment.timezone}
          </Fact>
          <Fact name="Hidden before it was sent">
            {hidden} {hidden === 1 ? "value" : "values"} and {redactions.headers}{" "}
            {redactions.headers === 1 ? "header" : "headers"}
          </Fact>
          {gaps.length > 0 && (
            <Fact name="What this report cannot show">
              <ul className="list-disc pl-5">
                {gaps.map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            </Fact>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

const VERDICT = {
  fixed: "said it is fixed",
  still_broken: "said it is still broken",
  cannot_check: "could not check it",
};

/** What QA answered, in one line. */
export const Verdict = ({
  verdict,
  nameOf,
}: {
  verdict: NonNullable<Attempt["verdict"]>;
  nameOf: NameOf;
}) => (
  <p className="wrap-anywhere">
    <strong>
      {nameOf(verdict.by, true)} {VERDICT[verdict.result]}
    </strong>
    {verdict.note && `: ${verdict.note}`}
  </p>
);

function Attempts({
  attempts,
  nameOf,
  reportId,
}: {
  attempts: readonly Attempt[];
  nameOf: NameOf;
  reportId: string | undefined;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Attempts</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="divide-y">
          {attempts.map((attempt) => (
            <li key={attempt.number} className="space-y-1 py-3 wrap-anywhere first:pt-0 last:pb-0">
              <p className="font-bold">
                Attempt {attempt.number} by {nameOf(attempt.fixer.member)}
                {attempt.fixer.via_token && ", through the CLI"}
              </p>
              <p>{attempt.handover.note}</p>
              {attempt.verdict && <Verdict verdict={attempt.verdict} nameOf={nameOf} />}
              {reportId && (
                <Link
                  to="/reports/$reportId/check"
                  params={{ reportId }}
                  search={{ attempt: attempt.number }}
                  className="text-link underline"
                >
                  Compare attempt {attempt.number}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
