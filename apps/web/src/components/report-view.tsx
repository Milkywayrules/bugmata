import type { Report } from "@usetarsee/contract/client";
import { Card, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { reportTour } from "@usetarsee/ui/report-tour";
import { blockText, confirmText, fixText } from "@usetarsee/ui/text";
import { Tour } from "@usetarsee/ui/tour";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { closeTour, useTourOpen } from "../lib/tour.ts";
import { Events, Player, useRecording } from "./recording.tsx";
import { When } from "./when.tsx";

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
  fixActions,
  confirmActions,
  onTourEnd,
}: {
  data: Report;
  /** The person who is looking. */
  meId?: string;
  above: ReactNode;
  fixActions: ReactNode;
  confirmActions: ReactNode;
  onTourEnd?: Parameters<typeof Tour>[0]["onEnd"];
}) {
  const { report, untrusted } = data;
  const { qa, attempts, close_proposal: proposal } = untrusted;
  const recording = useRecording(data);
  const touring = useTourOpen();
  const status = useRef<HTMLParagraphElement>(null);
  const help = useRef<HTMLElement>(null);
  useFocusAfterChange(`${report.status} ${report.possible_actions.join()}`, status);
  useEffect(() => {
    help.current = document.querySelector<HTMLElement>("[data-help]");
  }, []);

  const nameOf = (id: string) =>
    id === meId
      ? "you"
      : untrusted.people.find((person) => person.id === id)?.name || "someone without a name";
  const latest = attempts.at(-1);

  return (
    <article className="space-y-6">
      <header className="space-y-3">
        {above}
        <h1 className="text-3xl leading-tight font-bold wrap-anywhere">
          <span className="text-muted-foreground">#{report.number}</span> {qa.title}
        </h1>
        <p
          ref={status}
          tabIndex={-1}
          className="flex w-fit flex-wrap items-center gap-3 text-sm"
          data-slot="status"
        >
          <ReportStatus status={report.status} viaToken={report.assignee?.via_token} />
          <span>
            Reported by {nameOf(report.reporter)}, <When at={report.created_at} />
          </span>
          {report.assignee && <span>With {nameOf(report.assignee.member)}</span>}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="grid min-w-0 gap-6">
          <Player report={data} recording={recording} />
          <Details data={data} />
          {attempts.length > 0 && <Attempts attempts={attempts} nameOf={nameOf} />}
        </div>
        <div className="grid min-w-0 gap-6">
          <Events recording={recording} />
          {(report.status === "open" || report.status === "in_progress") && (
            <Card data-tour="fix">
              <CardHeader>
                <CardTitle level={2}>
                  {report.status === "open"
                    ? fixText.title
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
                {report.status === "open" && report.previous_fixer && !report.blocked && (
                  <p>{fixText.previousFixer(nameOf(report.previous_fixer))}</p>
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
                  Proposed to close by {nameOf(proposal.by)}: {proposal.note}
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
                  <p>{WAITING[report.status]}</p>
                  {confirmActions}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Tour
        steps={reportTour.steps}
        open={touring}
        returnFocusTo={help}
        onEnd={(result) => {
          closeTour();
          onTourEnd?.(result);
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

/**
 * The pressed button goes away when the report changes. Without this, focus goes with it.
 * It never takes focus from a person who did not have it on something that went away.
 */
function useFocusAfterChange(value: string, place: RefObject<HTMLElement | null>) {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const remember = (event: FocusEvent) => (last.current = event.target as Element);
    // A press on plain text means that the person left the button.
    const forget = () => (last.current = null);
    document.addEventListener("focusin", remember);
    document.addEventListener("pointerdown", forget, true);
    return () => {
      document.removeEventListener("focusin", remember);
      document.removeEventListener("pointerdown", forget, true);
    };
  }, []);
  useEffect(() => {
    if (document.activeElement === document.body && last.current && !last.current.isConnected) {
      place.current?.focus();
    }
  }, [value, place]);
}

const words = (name: string) => name.replaceAll("_", " ");

function Details({ data }: { data: Report }) {
  const { page } = data.untrusted;
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3">
          <Fact name="Page">{page.url}</Fact>
          <Fact name="Browser">
            {data.environment.browser}, {data.environment.viewport.join(" × ")}
          </Fact>
          {data.missing.length > 0 && (
            <Fact name="What is missing">
              <ul className="list-disc pl-5">
                {data.missing.map((item) => (
                  <li key={`${item.what} ${item.why}`}>
                    {words(item.what)}: {words(item.why)}
                    {item.count !== undefined && ` (${item.count})`}
                  </li>
                ))}
              </ul>
            </Fact>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="font-bold">{name}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
);

function Attempts({
  attempts,
  nameOf,
}: {
  attempts: Report["untrusted"]["attempts"];
  nameOf: (id: string) => string;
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
              {attempt.verdict && (
                <p className="text-muted-foreground">
                  {nameOf(attempt.verdict.by)}: {words(attempt.verdict.result)}
                  {attempt.verdict.note && `, ${attempt.verdict.note}`}
                </p>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
