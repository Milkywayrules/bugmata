import type { HistoryEntry, Report } from "@usetarsee/contract/client";
import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { closeReasonText } from "@usetarsee/ui/text";
import { historyQuery, membersQuery } from "../lib/queries.ts";
import { type NameOf, namesIn } from "./report-view.tsx";
import { When } from "./when.tsx";

function sentence(entry: HistoryEntry, nameOf: NameOf): string {
  const attempt = `attempt ${entry.attempt}`;
  switch (entry.what) {
    case "created":
      return "reported the bug";
    case "captured":
      return "added a recording";
    case "assign":
      return entry.member ? `assigned ${nameOf(entry.member)}` : "took the assignee off";
    case "allow_attempt":
      return "allowed another attempt";
    case "accept":
      return "started to fix it";
    case "hand_back":
      return entry.close_reason
        ? `gave it back and proposed to close it as ${closeReasonText[entry.close_reason]}`
        : "gave it back";
    case "hand_over":
      return `handed over ${attempt}`;
    case "confirm":
      return `confirmed ${attempt}`;
    case "still_broken":
      return `said that the bug is still there after ${attempt}`;
    case "cannot_check":
      return `could not check ${attempt}`;
    case "close":
      return `closed it${entry.close_reason ? ` as ${closeReasonText[entry.close_reason]}` : ""}`;
    case "decline_close":
      return "kept it open";
    case "reopen":
      return "opened it again";
  }
}

/** Who did what, oldest first. A fixer reads here why the one before gave up. */
export function History({ report }: { report: Report }) {
  const { me } = useRouteContext({ from: "/_app" });
  const workspace = me.workspaces.find(({ projects }) =>
    projects.some(({ id }) => id === report.report.project_id),
  );
  const history = useQuery(historyQuery(report.report.id));
  const members = useQuery({
    ...membersQuery(workspace?.id ?? "", workspace?.role),
    enabled: workspace !== undefined,
  });
  // The report does not name everyone who ever touched it.
  const nameOf = namesIn(
    [...report.untrusted.people, ...(members.data?.members ?? [])],
    me.person.id,
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>History</CardTitle>
      </CardHeader>
      <CardContent>
        {history.isError && <p role="alert">The history did not load. {history.error.message}</p>}
        <ol className="space-y-3">
          {history.data?.entries.map((entry) => (
            <li key={entry.id} className="wrap-anywhere">
              <p>
                {nameOf(entry.by, true)} {sentence(entry, nameOf)}
                {entry.via_token && ", through a connected tool"}
              </p>
              {entry.untrusted.note && <p className="font-medium">“{entry.untrusted.note.text}”</p>}
              <When at={entry.at} />
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
