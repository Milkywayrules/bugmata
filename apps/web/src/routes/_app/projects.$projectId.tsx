import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Button } from "@usetarsee/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@usetarsee/ui/empty";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { emptyText } from "@usetarsee/ui/text";
import { When } from "../../components/when.tsx";
import { reportsQuery } from "../../lib/queries.ts";

export const Route = createFileRoute("/_app/projects/$projectId")({
  beforeLoad: ({ context, params }) => {
    const project = context.me.workspaces
      .flatMap((workspace) => workspace.projects)
      .find(({ id }) => id === params.projectId);
    if (!project) throw notFound();
    return { project };
  },
  loader: ({ context, params }) =>
    context.queryClient.ensureInfiniteQueryData(reportsQuery(params.projectId)),
  component: Reports,
});

function Reports() {
  const { project } = Route.useRouteContext();
  const query = useSuspenseInfiniteQuery(reportsQuery(project.id));
  const reports = query.data.pages.flatMap((page) => page.reports);
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{project.name}</h1>
      {reports.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{emptyText.noReports.title}</EmptyTitle>
            <EmptyDescription>{emptyText.noReports.text}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button nativeButton={false} render={<Link to="/sample" />}>
              {emptyText.noReports.action}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul aria-label="Reports" className="divide-y rounded-lg border">
          {reports.map((report) => (
            <li
              key={report.id}
              className="hover:bg-muted relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
            >
              <span className="text-muted-foreground font-mono text-sm">#{report.number}</span>
              <Link
                to="/reports/$reportId"
                params={{ reportId: report.id }}
                className="min-w-48 flex-1 font-medium wrap-anywhere after:absolute after:inset-0"
              >
                {report.untrusted.title}
              </Link>
              <ReportStatus status={report.status} viaToken={report.assignee?.via_token} />
              <When at={report.updated_at} />
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          variant="outline"
          className="mt-4"
          disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          Show older reports
        </Button>
      )}
    </>
  );
}
