import { QA_ONLY_ACTIONS } from "@usetarsee/contract";
import { ApiError } from "@usetarsee/contract/client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Actions } from "../../components/actions.tsx";
import { ReportView } from "../../components/report-view.tsx";
import { reportQuery } from "../../lib/queries.ts";

export const Route = createFileRoute("/_app/reports/$reportId")({
  loader: async ({ context, params }) => {
    try {
      const { report } = await context.queryClient.ensureQueryData(reportQuery(params.reportId));
      return { number: report.number };
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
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
      fixActions={<Actions report={data} only={["accept", "allow_attempt", "hand_back"]} />}
      confirmActions={<Actions report={data} only={QA_ONLY_ACTIONS} />}
    />
  );
}
