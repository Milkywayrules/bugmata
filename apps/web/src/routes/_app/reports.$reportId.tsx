import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { buttonVariants } from "@usetarsee/ui/button";
import { cn } from "@usetarsee/ui/cn";
import { actionText } from "@usetarsee/ui/text";
import { Actions } from "../../components/actions.tsx";
import { CopyButton } from "../../components/copy-button.tsx";
import { HandToAi } from "../../components/hand-to-ai.tsx";
import { History } from "../../components/history.tsx";
import { TestDraftButton } from "../../components/test-draft.tsx";
import { ReportView } from "../../components/report-view.tsx";
import { openReport, reportQuery } from "../../lib/queries.ts";

export const Route = createFileRoute("/_app/reports/$reportId")({
  loader: async ({ context, params }) => {
    const { report } = await openReport(context.queryClient, params.reportId);
    return { number: report.number };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `Report #${loaderData.number} · usetarsee` : "usetarsee" }],
  }),
  component: ReportPage,
});

function ReportPage() {
  const { reportId } = Route.useParams();
  const { data } = useSuspenseQuery(reportQuery(reportId));
  const { me } = Route.useRouteContext();
  const can = data.report.possible_actions;
  const latest = data.untrusted.attempts.at(-1);
  const isWaiting = data.report.status === "fix_ready" && latest;
  return (
    <ReportView
      // Another report starts at the beginning again.
      key={reportId}
      data={data}
      meId={me.person.id}
      above={
        <Link
          to="/projects/$projectId"
          params={{ projectId: data.report.project_id }}
          className="text-link text-sm underline"
        >
          All reports
        </Link>
      }
      tools={
        <CopyButton text={`${location.origin}/reports/${data.report.id}`}>Copy link</CopyButton>
      }
      fixActions={
        <Actions report={data} only={["accept", "allow_attempt", "hand_back", "assign"]}>
          {can.includes("hand_over") && <TestDraftButton report={data} />}
          {can.includes("accept") && <HandToAi reportId={data.report.id} />}
          {can.includes("hand_over") && (
            <Link
              to="/reports/$reportId/hand-over"
              params={{ reportId }}
              className={cn(buttonVariants(), "-order-1")}
            >
              {actionText.hand_over}
            </Link>
          )}
        </Actions>
      }
      confirmActions={
        <>
          {isWaiting && (
            // The answer is given there, next to what it is about.
            <Link
              to="/reports/$reportId/check"
              params={{ reportId }}
              search={{ attempt: latest.number }}
              className={cn(buttonVariants())}
            >
              Compare before and after
            </Link>
          )}
          {/* Always here, so that an open form keeps its text when someone else is faster. */}
          <Actions report={data} only={isWaiting ? [] : ["close", "decline_close", "reopen"]} />
        </>
      }
      comparable
      below={<History report={data} />}
    />
  );
}
