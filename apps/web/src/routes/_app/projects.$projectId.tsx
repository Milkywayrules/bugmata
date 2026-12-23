import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@usetarsee/ui/alert";
import { Button, buttonVariants } from "@usetarsee/ui/button";
import { cn } from "@usetarsee/ui/cn";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@usetarsee/ui/empty";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { emptyText } from "@usetarsee/ui/text";
import { FirstSteps } from "../../components/first-steps.tsx";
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
  head: ({ match }) => ({ meta: [{ title: `${match.context.project.name} · usetarsee` }] }),
  component: Reports,
});

function Reports() {
  const { project, me } = Route.useRouteContext();
  const query = useSuspenseInfiniteQuery(reportsQuery(project.id));
  const reports = query.data.pages.flatMap((page) => page.reports);
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{project.name}</h1>
      <FirstSteps key={project.id} projectId={project.id} personId={me.person.id} />
      {reports.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{emptyText.noReports.title}</EmptyTitle>
            <EmptyDescription>{emptyText.noReports.text}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link to="/sample" className={cn(buttonVariants({ variant: "outline" }))}>
              {emptyText.noReports.action}
            </Link>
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
      {query.isFetchNextPageError && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{query.error?.message}</AlertDescription>
        </Alert>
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
