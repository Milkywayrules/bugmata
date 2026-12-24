import type { Report as FullReport } from "@usetarsee/contract";
import { draftTest } from "@usetarsee/contract/test-draft";
import type { Report } from "@usetarsee/contract/client";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@usetarsee/ui/button";
import { toast } from "@usetarsee/ui/toast";
import { FileCode } from "lucide-react";
import { stepsQuery } from "../lib/queries.ts";

/** Saves the draft of a Playwright test, as `usetarsee report test` does. */
export function TestDraftButton({ report }: { report: Report }) {
  const client = useQueryClient();
  const save = async () => {
    const { steps } = report.untrusted.page;
    // The report holds only the first steps, and a test needs all of them.
    const isPart = steps !== null && steps.total > steps.entries.length;
    const all = isPart
      ? await client.fetchQuery(stepsQuery(report.capture.id))
      : (steps?.entries ?? null);
    const draft = draftTest(report as FullReport, all);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([draft.text], { type: "text/plain" }));
    link.download = draft.file_name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    toast.add({
      title: "Test draft saved",
      description: `Fill in ${draft.to_fill_in} ${draft.to_fill_in === 1 ? "place" : "places"} before you run it. Search it for fillIn.`,
    });
  };
  return (
    <Button
      variant="outline"
      onClick={() =>
        void save().catch(() => toast.add({ title: "The draft could not be made. Try again." }))
      }
    >
      <FileCode aria-hidden />
      Save a test draft
    </Button>
  );
}
