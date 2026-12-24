import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@bugmata/ui/button";
import { sampleReport, sampleReportWithFix } from "@bugmata/ui/sample-report";
import { actionText } from "@bugmata/ui/text";
import { useState } from "react";
import { findStatus, ReportView } from "../../components/report-view.tsx";

export const Route = createFileRoute("/_app/sample")({
  head: () => ({ meta: [{ title: "Sample report · bugmata" }] }),
  component: Sample,
});

const confirmed: typeof sampleReport = {
  ...sampleReportWithFix,
  report: { ...sampleReportWithFix.report, status: "confirmed" },
};

/** A report that people can play with. Nothing here reaches the server. */
function Sample() {
  const [data, setData] = useState(sampleReport);
  const change = (next: typeof sampleReport) => {
    setData(next);
    findStatus()?.focus();
  };
  return (
    <ReportView
      data={data}
      above={
        <p className="text-muted-foreground text-sm">
          This is a sample with made-up data. Press anything you like, nothing is saved.
        </p>
      }
      fixActions={
        <>
          <p>Take it, and the fix is ready right away. Only in the sample, sadly.</p>
          <Button onClick={() => change(sampleReportWithFix)}>{actionText.accept}</Button>
        </>
      }
      confirmActions={
        data !== sampleReport && (
          <div className="flex flex-wrap gap-2">
            {data === sampleReportWithFix && (
              <Button onClick={() => change(confirmed)}>{actionText.confirm}</Button>
            )}
            <Button variant="outline" onClick={() => change(sampleReport)}>
              {data === confirmed ? "Start over" : actionText.still_broken}
            </Button>
          </div>
        )
      }
    />
  );
}
