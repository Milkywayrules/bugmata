import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@usetarsee/ui/button";
import { sampleReport, sampleReportWithFix } from "@usetarsee/ui/sample-report";
import { actionText } from "@usetarsee/ui/text";
import { useState } from "react";
import { findStatus, ReportView } from "../../components/report-view.tsx";

export const Route = createFileRoute("/_app/sample")({
  head: () => ({ meta: [{ title: "Sample report · usetarsee" }] }),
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
          This is a sample with invented data. Try the buttons, nothing is saved.
        </p>
      }
      fixActions={
        <>
          <p>In the sample, the fix is ready right after you take it.</p>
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
