import { ReportStatus as Status } from "@usetarsee/contract/client";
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
import { blockText, emptyText, statusText } from "@usetarsee/ui/text";
import { FirstSteps } from "../../components/first-steps.tsx";
import { namesIn } from "../../components/report-view.tsx";
import { When } from "../../components/when.tsx";
import { reportsQuery } from "../../lib/queries.ts";

/** First what waits for a person, and last what is done. */
const FILTERS = ["fix_ready", "open", "in_progress", "confirmed", "closed"] as const;

export const Route = createFileRoute("/_app/projects/$projectId")({
  validateSearch: ({ status }: Record<string, unknown>): { status?: Status } =>
    FILTERS.some((known) => known === status) ? { status: status as Status } : {},
  loaderDeps: ({ search }) => search,
  beforeLoad: ({ context, params }) => {
    const project = context.me.workspaces
      .flatMap((workspace) => workspace.projects)
      .find(({ id }) => id === params.projectId);
    if (!project) throw notFound();
    return { project };
  },
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureInfiniteQueryData(reportsQuery(params.projectId, deps.status)),
  head: ({ match }) => ({ meta: [{ title: `${match.context.project.name} · usetarsee` }] }),
  component: Reports,
});

function Reports() {
  const { project, me } = Route.useRouteContext();
  const { status } = Route.useSearch();
  const query = useSuspenseInfiniteQuery(reportsQuery(project.id, status));
  const reports = query.data.pages.flatMap((page) => page.reports);
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">{project.name}</h1>
      <FirstSteps key={project.id} projectId={project.id} personId={me.person.id} />
      <nav aria-label="Filter reports" className="mb-6 flex flex-wrap gap-1">
        {[undefined, ...FILTERS].map((filter) => (
          <Link
            key={filter ?? "all"}
            to="/projects/$projectId"
            params={{ projectId: project.id }}
            search={filter ? { status: filter } : {}}
            activeOptions={{ exact: true }}
            className="hover:bg-muted aria-[current=page]:border-foreground aria-[current=page]:bg-muted rounded-md border-2 border-transparent px-3 py-1.5 text-sm font-bold"
          >
            {filter ? statusText[filter] : "All"}
          </Link>
        ))}
      </nav>
      {reports.length === 0 && status ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{emptyText.noMatches.title}</EmptyTitle>
            <EmptyDescription>Nothing here is “{statusText[status]}” right now.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : reports.length === 0 ? (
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
              <span className="text-muted-foreground text-sm">
                {report.blocked
                  ? blockText[report.blocked].title
                  : report.assignee &&
                    `With ${namesIn(report.untrusted.people, me.person.id)(report.assignee.member)}`}
              </span>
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
