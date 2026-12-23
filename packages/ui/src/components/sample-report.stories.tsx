import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bot, Wrench } from "lucide-react";
import { useRef, useState } from "react";
import { momentAt, momentsOf } from "../lib/moments.ts";
import { reportTour } from "../report-tour.ts";
import { sampleReport, sampleReportWithFix } from "../sample-report.ts";
import { actionText, confirmText, fixText } from "../text.ts";
import { Button } from "./button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "./card.tsx";
import { EventList } from "./event-list.tsx";
import { ReportStatus } from "./report-status.tsx";
import { Timeline } from "./timeline.tsx";
import { Tour, TourOffer, type TourResult } from "./tour.tsx";

const meta = {
  title: "Screens/Sample report",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Shows how the parts fit together. The web app has the real screen. */
function SampleScreen({ report }: { report: typeof sampleReport }) {
  const { page, qa } = report.untrusted;
  const moments = momentsOf({
    steps: page.steps?.entries ?? null,
    network: page.network?.entries ?? null,
    logs: page.logs?.entries ?? null,
  });
  const firstFailure = moments.find((moment) => moment.failed);
  const [atMs, setAtMs] = useState(firstFailure?.atMs ?? 0);
  // Several moments can share one time, so a click has to remember which one it was.
  const [picked, setPicked] = useState(firstFailure);
  const selected = picked?.atMs === atMs ? picked : momentAt(moments, atMs);
  const [touring, setTouring] = useState(false);
  const [result, setResult] = useState<TourResult>();
  const again = useRef<HTMLButtonElement>(null);
  const ready = report.report.status === "fix_ready";

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-7">
      {!result && (
        <TourOffer
          {...reportTour.offer}
          onStart={() => setTouring(true)}
          onDismiss={() => setResult({ outcome: "skipped" })}
        />
      )}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-[1_1_24rem]">
          <h1 className="text-3xl leading-tight font-bold">{qa.title}</h1>
          <p className="text-muted-foreground mt-1">
            Recorded by Sari on {page.title}, {report.environment.browser} on{" "}
            {report.environment.os}
          </p>
        </div>
        <ReportStatus status={report.report.status} />
        <Button ref={again} variant="outline" onClick={() => setTouring(true)}>
          Show me around
        </Button>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardContent>
            <div data-tour="timeline">
              <Timeline
                moments={moments}
                durationMs={report.capture.duration_ms}
                valueMs={atMs}
                onChange={setAtMs}
              />
            </div>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="font-bold">Expected</dt>
                <dd>{qa.expected}</dd>
              </div>
              <div>
                <dt className="font-bold">What happened</dt>
                <dd>{qa.actual}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <div className="grid gap-6">
          <Card data-tour="events" className="gap-3 pb-0">
            <CardHeader>
              <CardTitle level={2}>Events</CardTitle>
            </CardHeader>
            <EventList
              moments={moments}
              selected={selected?.key}
              onSelect={(moment) => {
                setPicked(moment);
                setAtMs(moment.atMs);
              }}
            />
          </Card>
          {!ready && (
            <Card data-tour="fix">
              <CardHeader>
                <CardTitle level={2}>{fixText.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="lg" className="flex-1">
                  <Wrench aria-hidden /> {actionText.accept}
                </Button>
                <Button size="lg" variant="ai" className="flex-1">
                  <Bot aria-hidden /> {fixText.ai}
                </Button>
                <Button variant="ghost">{actionText.assign}</Button>
              </CardContent>
            </Card>
          )}
          <Card data-tour="confirm">
            <CardHeader>
              <CardTitle level={2}>{confirmText.title}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {ready ? (
                <>
                  <p>{report.untrusted.attempts[0]?.handover.note}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button>{actionText.confirm}</Button>
                    <Button variant="outline">{actionText.still_broken}</Button>
                    <Button variant="ghost">{actionText.cannot_check}</Button>
                  </div>
                  <p className="text-muted-foreground text-sm">{confirmText.otherBug}</p>
                </>
              ) : (
                <p>{confirmText.nothingYet}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <Tour
        steps={reportTour.steps}
        open={touring}
        returnFocusTo={again}
        onEnd={(ended) => {
          setTouring(false);
          if (ended.outcome !== "unavailable") setResult(ended);
        }}
      />
      {result && <output className="sr-only">{JSON.stringify(result)}</output>}
    </main>
  );
}

export const Open: Story = { render: () => <SampleScreen report={sampleReport} /> };
/** The fix panel is gone here, so the tour has three steps. */
export const NeedsACheck: Story = { render: () => <SampleScreen report={sampleReportWithFix} /> };
