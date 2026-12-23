import { ApiError, type Report } from "@usetarsee/contract/client";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ReportStatus } from "@usetarsee/ui/report-status";
import { type ReactNode, useRef } from "react";
import { Actions, CLOSE_REASONS } from "../../components/actions.tsx";
import { When } from "../../components/when.tsx";
import { assetLinkQuery, reportQuery } from "../../lib/queries.ts";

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

type Asset = Report["capture"]["assets"][number];

function ReportPage() {
  const { reportId } = Route.useParams();
  const { data } = useSuspenseQuery(reportQuery(reportId));
  const { report, untrusted } = data;
  const { qa, page } = untrusted;
  const { me } = Route.useRouteContext();
  const nameOf = (id: string) =>
    // First, because someone else could call themselves "you".
    id === me.person.id
      ? "you"
      : untrusted.people.find((person) => person.id === id)?.name || "someone without a name";

  // Everything under `untrusted` is drawn as plain text, never as HTML or a link.
  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <Link
          to="/projects/$projectId"
          params={{ projectId: report.project_id }}
          className="text-link text-sm underline"
        >
          All reports
        </Link>
        <h1 className="text-2xl font-semibold wrap-anywhere">
          <span className="text-muted-foreground">#{report.number}</span> {qa.title}
        </h1>
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <ReportStatus status={report.status} viaToken={report.assignee?.via_token} />
          <span>
            Reported by {nameOf(report.reporter)}, <When at={report.created_at} />
          </span>
          {report.assignee && <span>With {nameOf(report.assignee.member)}</span>}
        </p>
        {report.blocked === "attempt_limit" && (
          <p>Three fixes did not work. A person has to allow the next attempt.</p>
        )}
        {untrusted.close_proposal && (
          <p className="wrap-anywhere">
            {nameOf(untrusted.close_proposal.by)} proposes to close this report as{" "}
            {CLOSE_REASONS[untrusted.close_proposal.reason]}: {untrusted.close_proposal.note}
          </p>
        )}
        <Actions report={data} />
      </header>

      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact name="Expected">{qa.expected}</Fact>
        <Fact name="Actual">{qa.actual}</Fact>
        <Fact name="Page">{page.url}</Fact>
        <Fact name="Browser">
          {data.environment.browser}, {data.environment.viewport.join(" × ")}
        </Fact>
      </dl>

      {data.capture.assets.length > 0 && (
        <Section title="Pictures and video">
          <div className="grid gap-4 sm:grid-cols-2">
            {data.capture.assets.map((asset, index) => (
              <AssetView key={asset.id} asset={asset} number={index + 1} />
            ))}
          </div>
        </Section>
      )}

      <Entries title="Steps" list={page.steps}>
        {(step) => [
          step.t_ms,
          [step.action, step.role, step.name ?? (step.name_removed && "(name hidden)"), step.url]
            .filter(Boolean)
            .join(" "),
        ]}
      </Entries>
      <Entries title="Console" list={page.logs}>
        {(log) => [log.t_ms, `${log.kind}: ${log.text}`]}
      </Entries>
      <Entries title="Requests" list={page.network}>
        {(request) => [
          request.start_ms,
          `${request.method} ${request.url} ${request.status ?? request.error ?? "no answer"}`,
        ]}
      </Entries>

      {untrusted.attempts.length > 0 && (
        <Section title="Attempts">
          <ol className="space-y-3">
            {untrusted.attempts.map((attempt) => (
              <li key={attempt.number} className="rounded-lg border p-4 wrap-anywhere">
                <p className="font-medium">
                  Attempt {attempt.number} by {nameOf(attempt.fixer.member)}
                  {attempt.fixer.via_token && ", through the CLI"}
                </p>
                <p>{attempt.handover.note}</p>
                {attempt.verdict && (
                  <p className="text-muted-foreground">
                    {nameOf(attempt.verdict.by)}: {attempt.verdict.result.replaceAll("_", " ")}
                    {attempt.verdict.note && `, ${attempt.verdict.note}`}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="What is missing">
        <ul className="list-disc pl-5">
          {data.missing.map((item) => (
            <li key={`${item.what} ${item.why}`}>
              {item.what.replaceAll("_", " ")}: {item.why.replaceAll("_", " ")}
              {item.count !== undefined && ` (${item.count})`}
            </li>
          ))}
        </ul>
      </Section>
    </article>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="text-muted-foreground text-sm">{name}</dt>
    <dd className="wrap-anywhere whitespace-pre-wrap">{children}</dd>
  </div>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3">
    <h2 className="text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

function Entries<T>({
  title,
  list,
  children,
}: {
  title: string;
  list: { total: number; entries: T[] } | null;
  children: (entry: T) => [milliseconds: number, text: string];
}) {
  if (!list) return <Section title={title}>Not recorded.</Section>;
  if (list.total === 0) return <Section title={title}>None.</Section>;
  return (
    <Section title={title}>
      <ol className="divide-y rounded-lg border font-mono text-sm">
        {list.entries.map((entry, index) => {
          const [at, text] = children(entry);
          return (
            <li key={index} className="flex gap-4 px-3 py-2">
              <span className="text-muted-foreground shrink-0">{(at / 1000).toFixed(1)} s</span>
              <span className="wrap-anywhere">{text}</span>
            </li>
          );
        })}
      </ol>
      {list.total > list.entries.length && (
        <p className="text-muted-foreground text-sm">
          The first {list.entries.length} of {list.total}.
        </p>
      )}
    </Section>
  );
}

function AssetView({ asset, number }: { asset: Asset; number: number }) {
  const resumeAt = useRef(0);
  const link = useQuery({ ...assetLinkQuery(asset.id), enabled: asset.state === "ready" });
  const name = `${asset.kind === "video" ? "Video" : "Screenshot"} ${number}`;
  if (asset.gone) {
    return (
      <p>
        {name} is gone since <When at={asset.gone.since} />.
      </p>
    );
  }
  if (asset.state !== "ready") return <p>{name} is still being uploaded.</p>;
  if (link.isError) return <p role="alert">{name} could not load.</p>;
  if (!link.data) return <p>{name} is loading.</p>;
  return asset.kind === "video" ? (
    // A recording of a bug has no captions that we could show.
    // oxlint-disable-next-line jsx-a11y/media-has-caption
    <video
      src={link.data.url}
      controls
      preload="metadata"
      aria-label={name}
      onError={(event) => {
        // The link has run out. Get a new one, and go on from the same moment.
        if (Date.parse(link.data.expires_at) > Date.now()) return;
        resumeAt.current = event.currentTarget.currentTime;
        void link.refetch();
      }}
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = resumeAt.current;
      }}
    />
  ) : (
    <img src={link.data.url} alt={name} className="rounded-lg border" />
  );
}
