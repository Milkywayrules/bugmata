import { MASKED } from "@usetarsee/contract";
import { Button } from "@usetarsee/ui/button";
import { cn } from "@usetarsee/ui/cn";
import { clock, describeRequest, describeStep, requestFailed } from "@usetarsee/ui/moments";
import { CircleAlert, MousePointerClick, Network, Terminal } from "lucide-react";
import { memo, useMemo, useState } from "react";
import type { Entry } from "../../capture/messages.ts";
import { type Choices, stepOf } from "../../capture/send.ts";
import { timeOf } from "../../capture/store.ts";

const KINDS = {
  step: { icon: MousePointerClick, one: "Step", many: "Steps" },
  request: { icon: Network, one: "Request", many: "Requests" },
  log: { icon: Terminal, one: "Console message", many: "Console" },
} as const;
type Kind = keyof typeof KINDS;

function describe(
  entry: Entry,
  nameHidden: boolean,
  chosen: string | undefined,
): { text: string; failed: boolean } {
  if (entry.kind === "log") {
    return { text: entry.data.text, failed: ["error", "exception"].includes(entry.data.kind) };
  }
  if (entry.kind === "request") {
    const request = { ...entry.data, id: 1 };
    return { text: describeRequest(request), failed: requestFailed(request) };
  }
  return { text: describeStep(stepOf(entry.data, nameHidden, chosen)), failed: false };
}

const headers = (list: Record<string, string> | undefined) =>
  Object.entries(list ?? {})
    .map((pair) => pair.join(": "))
    .join("\n");

/** The parts that do not fit in one line. They are sent too, so QA can open them. */
function detailsOf(entry: Entry): [string, string][] {
  if (entry.kind === "log") return entry.data.stack ? [["Stack", entry.data.stack]] : [];
  if (entry.kind === "step") return [];
  const { request_headers, response_headers, end_ms, start_ms } = entry.data;
  const parts: [string, string][] = [
    ["Took", end_ms === undefined ? "" : `${end_ms - start_ms} ms`],
    ["Sent headers", headers(request_headers)],
    ["Received headers", headers(response_headers)],
  ];
  return parts.filter(([, text]) => text);
}

export function RecordedList({
  entries,
  out,
  hiddenNames,
  revealed,
  onToggle,
}: {
  entries: Entry[];
  out: ReadonlySet<string>;
  hiddenNames: ReadonlySet<string>;
  /** Only the options that QA revealed. */
  revealed: Choices;
  onToggle: (key: string) => void;
}) {
  const [shown, setShown] = useState<Kind | "all">("all");
  const counts = useMemo(() => {
    const sums = { all: entries.length, step: 0, request: 0, log: 0 };
    for (const { kind } of entries) sums[kind] += 1;
    return sums;
  }, [entries]);
  const filters = [
    ["all", "All"],
    ["step", KINDS.step.many],
    ["request", KINDS.request.many],
    ["log", KINDS.log.many],
  ] as const;

  return (
    <>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Show</legend>
        {filters.map(([kind, label]) => (
          <Button
            key={kind}
            size="sm"
            variant="outline"
            aria-pressed={shown === kind}
            className="aria-pressed:border-foreground aria-pressed:bg-muted"
            onClick={() => setShown(kind)}
          >
            {label} <span className="font-mono font-normal">{counts[kind]}</span>
          </Button>
        ))}
      </fieldset>
      {counts[shown] === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing here.</p>
      ) : (
        <ol
          aria-label="Everything that was recorded"
          className="border-border flex max-h-[32rem] flex-col overflow-y-auto rounded-lg border"
        >
          {entries.map(
            (entry) =>
              (shown === "all" || shown === entry.kind) && (
                <Row
                  key={entry.key}
                  entry={entry}
                  isOut={out.has(entry.key)}
                  nameHidden={hiddenNames.has(entry.key)}
                  chosen={revealed.get(entry.key)}
                  onToggle={onToggle}
                />
              ),
          )}
        </ol>
      )}
    </>
  );
}

// A recording can have 15,000 of these, so only the changed one is drawn again.
const Row = memo(function Row({
  entry,
  isOut,
  nameHidden,
  chosen,
  onToggle,
}: {
  entry: Entry;
  isOut: boolean;
  nameHidden: boolean;
  chosen: string | undefined;
  onToggle: (key: string) => void;
}) {
  const { icon: Icon, one } = KINDS[entry.kind];
  const { text, failed } = describe(entry, nameHidden, chosen);
  const details = detailsOf(entry);
  const time = clock(timeOf(entry));
  return (
    <li className="border-border flex min-h-12 shrink-0 items-start gap-3 px-3 py-2 text-sm [contain-intrinsic-size:auto_3rem] [content-visibility:auto] not-first:border-t">
      <span className="pt-1 font-mono">{time}</span>
      <Icon className="text-muted-foreground mt-1.5 size-4 shrink-0" aria-hidden />
      <span className="sr-only">{one}:</span>
      <div className={cn("min-w-0 flex-1 pt-1", isOut && "text-muted-foreground")}>
        {isOut ? (
          "Removed"
        ) : (
          <>
            <span className={cn("wrap-anywhere", entry.kind !== "step" && "font-mono")}>
              {text}
            </span>
            {failed && (
              <span className="text-destructive ml-2 inline-flex items-center gap-1 align-text-bottom text-xs font-bold">
                <CircleAlert className="size-4" aria-hidden /> Error
              </span>
            )}
            {details.length > 0 && (
              <details className="mt-1">
                <summary className="text-muted-foreground w-fit cursor-pointer">Details</summary>
                <dl className="mt-1 space-y-2">
                  {details.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-mono text-xs wrap-anywhere whitespace-pre-wrap">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </>
        )}
      </div>
      <Button variant="outline" size="sm" onClick={() => onToggle(entry.key)}>
        {isOut ? "Undo" : "Remove"}
        <span className="sr-only">
          {isOut ? ` removing what was at ${time}` : ` ${text === MASKED ? one : text}`}
        </span>
      </Button>
    </li>
  );
});
