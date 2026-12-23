import type { LogEntry, NetworkRequest, Report, Step } from "@usetarsee/contract/client";
import { useQuery } from "@tanstack/react-query";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { EventList } from "@usetarsee/ui/event-list";
import { clock, type Moment, momentAt, momentsOf } from "@usetarsee/ui/moments";
import { NativeSelect, NativeSelectOption } from "@usetarsee/ui/native-select";
import { captureText } from "@usetarsee/ui/text";
import { Timeline } from "@usetarsee/ui/timeline";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { entriesQuery } from "../lib/queries.ts";
import { Notice, Visuals } from "./asset.tsx";

interface Lists {
  steps: Step[] | null;
  network: NetworkRequest[] | null;
  logs: LogEntry[] | null;
}

/** Everything in a capture, on one clock. */
export function useRecording(report: Report) {
  const { page } = report.untrusted;
  const parts = [page.steps, page.network, page.logs];
  const isPart = parts.some((list) => list && list.total > list.entries.length);
  const all = useQuery({ ...entriesQuery(report.capture.id), enabled: isPart });
  const { lists, moments } = useMemo(() => {
    const found: Lists = {
      steps: page.steps && (all.data?.steps ?? page.steps.entries),
      network: page.network && (all.data?.network ?? page.network.entries),
      logs: page.logs && (all.data?.logs ?? page.logs.entries),
    };
    return { lists: found, moments: momentsOf(found) };
  }, [page, all.data]);
  const total = parts.reduce((sum, list) => sum + (list?.total ?? 0), 0);

  const video = useRef<HTMLVideoElement>(null);
  const film = report.capture.assets.find(({ kind }) => kind === "video");
  const videoStart = film?.start_ms ?? 0;
  const [position, setPosition] = useState<{ atMs: number; key?: string }>(() => {
    // Without a video to watch from the start, begin where it went wrong.
    const failure = film ? undefined : moments.find(({ failed }) => failed);
    return failure ? { atMs: failure.atMs, key: failure.key } : { atMs: 0 };
  });
  // Where the video should be, in seconds, while it is not there on its own yet: it
  // may still load, or the person chose a moment before or after it.
  const wanted = useRef<number>(undefined);
  // Several moments can share one time, so a click has to remember which one it was.
  const selected =
    moments.find(({ key }) => key === position.key) ?? momentAt(moments, position.atMs);

  return {
    lists,
    moments,
    selected,
    atMs: position.atMs,
    recorded: parts.some(Boolean),
    total,
    loading: isPart && all.isPending,
    failed: all.isError,
    goTo(atMs: number, key?: string) {
      setPosition(key ? { atMs, key } : { atMs });
      wanted.current = Math.max(0, atMs - videoStart) / 1000;
      if (video.current) video.current.currentTime = wanted.current;
    },
    video: {
      ref: video,
      /** The video plays, or somebody used its own controls. */
      follow({ currentTime, duration, readyState }: HTMLVideoElement) {
        if (readyState === HTMLMediaElement.HAVE_NOTHING) return;
        if (wanted.current !== undefined) {
          const goal = Math.min(wanted.current, duration);
          if (Math.abs(currentTime - goal) < 0.25) return;
          wanted.current = undefined;
        }
        const atMs = Math.round(videoStart + currentTime * 1000);
        setPosition((now) => (Math.abs(now.atMs - atMs) < 250 ? now : { atMs }));
      },
      /** A new link starts the video again, so remember where it was. */
      keepPlace({ currentTime }: HTMLVideoElement) {
        wanted.current ??= currentTime;
      },
      /** Also after a look at a picture, which takes the video off the page. */
      restorePlace(element: HTMLVideoElement) {
        wanted.current ??= Math.max(0, position.atMs - videoStart) / 1000;
        element.currentTime = wanted.current;
      },
    },
  };
}
type Recording = ReturnType<typeof useRecording>;

export function Player({ report, recording }: { report: Report; recording: Recording }) {
  const { qa } = report.untrusted;
  const { assets, duration_ms } = report.capture;
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        {assets.length > 0 ? (
          <Visuals assets={assets} label="The bug" video={recording.video} />
        ) : (
          <Notice>This report has no screenshot or video.</Notice>
        )}
        {recording.recorded && (
          <div data-tour="timeline">
            <Timeline
              moments={recording.moments}
              durationMs={duration_ms}
              valueMs={recording.atMs}
              onChange={(ms) => recording.goTo(ms)}
            />
          </div>
        )}
        {recording.selected && (
          <MomentDetails moment={recording.selected} lists={recording.lists} />
        )}
        <Claims qa={qa} />
      </CardContent>
    </Card>
  );
}

/** What QA expected and what they got instead. */
export const Claims = ({ qa }: { qa: Report["untrusted"]["qa"] }) => (
  <dl className="grid gap-4 text-base sm:grid-cols-2">
    <Fact name="Expected">{qa.expected}</Fact>
    <Fact name="What happened">{qa.actual}</Fact>
  </dl>
);

export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="font-bold">{name}</dt>
    <dd className="wrap-anywhere whitespace-pre-wrap">{children}</dd>
  </div>
);

const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function stepFacts(step: Step): [string, string][] {
  const facts: [string, string][] = [];
  if (step.role) facts.push(["Element", step.role]);
  if (step.nth && step.of && step.of > 1) {
    facts.push(["Which one", `${step.nth} of ${step.of} with this name`]);
  }
  if (step.value) facts.push(["Value", "Hidden before it was sent"]);
  if (step.keystrokes) facts.push(["Keys pressed", String(step.keystrokes)]);
  if (step.until_ms) facts.push(["Took", seconds(step.until_ms - step.t_ms)]);
  return facts;
}

const headerLines = (headers: Record<string, string> | undefined) =>
  Object.entries(headers ?? {})
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n");

function requestFacts(request: NetworkRequest): [string, string][] {
  return [
    ["Started", clock(request.start_ms)],
    [
      "Took",
      request.end_ms === undefined
        ? "It never finished"
        : seconds(request.end_ms - request.start_ms),
    ],
  ];
}

/** What a fixer needs to know about one moment, beyond the line in the list. */
function MomentDetails({ moment, lists }: { moment: Moment; lists: Lists }) {
  const id = moment.key.slice(moment.key.indexOf("-") + 1);
  let facts: [string, string][] = [];
  let blocks: [string, string][] = [];
  if (moment.kind === "step") {
    const step = lists.steps?.[Number(id)];
    if (step) facts = stepFacts(step);
  } else if (moment.kind === "request") {
    const request = lists.network?.find((each) => String(each.id) === id);
    if (request) {
      facts = requestFacts(request);
      blocks = [
        ["Request headers", headerLines(request.request_headers)],
        ["Response headers", headerLines(request.response_headers)],
      ];
    }
  } else {
    const entry = lists.logs?.[Number(id)];
    if (entry) {
      facts = [["Kind", entry.kind === "exception" ? "Uncaught error" : entry.kind]];
      if (entry.truncated) facts.push(["Length", "This text was longer and is cut"]);
      blocks = [["Stack", entry.stack ?? ""]];
    }
  }
  return (
    <section aria-label="Selected event" className="bg-muted space-y-3 rounded-lg p-4">
      <p className="font-bold wrap-anywhere">
        <span className="mr-3 font-mono font-normal">{clock(moment.atMs)}</span>
        {moment.text}
      </p>
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1">
          {facts.map(([name, value]) => (
            <div key={name} className="flex gap-2">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {blocks.map(
        ([name, text]) =>
          text && (
            <div key={name}>
              <p className="text-muted-foreground">{name}</p>
              <pre className="font-mono text-sm wrap-anywhere whitespace-pre-wrap">{text}</pre>
            </div>
          ),
      )}
    </section>
  );
}

const FILTERS = {
  all: { label: "Everything", fits: () => true },
  failed: { label: "Errors", fits: (moment: Moment) => moment.failed },
  step: { label: "Actions", fits: (moment: Moment) => moment.kind === "step" },
  request: { label: "Requests", fits: (moment: Moment) => moment.kind === "request" },
  log: { label: "Console", fits: (moment: Moment) => moment.kind === "log" },
};
type Filter = keyof typeof FILTERS;

export function Events({ recording }: { recording: Recording }) {
  const { moments, recorded, loading, failed, selected } = recording;
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => moments.filter(FILTERS[filter].fits), [moments, filter]);
  const list = useRef<HTMLOListElement>(null);

  const selectedKey = selected?.key;
  // Keeps the current line in view while a video plays, without moving the page.
  useEffect(() => {
    const line = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (!list.current || !line || !selectedKey || shown.length === 0) return;
    const box = list.current.getBoundingClientRect();
    const { top, bottom } = line.getBoundingClientRect();
    if (top < box.top) list.current.scrollTop -= box.top - top;
    else if (bottom > box.bottom) list.current.scrollTop += bottom - box.bottom;
  }, [selectedKey, shown]);

  return (
    <Card data-tour="events" className="gap-3 pb-0">
      <CardHeader>
        <CardTitle level={2}>Events</CardTitle>
        {moments.length > 0 && (
          <CardAction>
            <NativeSelect
              size="sm"
              aria-label="Show"
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              {Object.entries(FILTERS).map(([value, { label, fits }]) => (
                <NativeSelectOption key={value} value={value}>
                  {label} ({moments.filter(fits).length})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </CardAction>
        )}
      </CardHeader>
      {shown.length === 0 ? (
        <CardContent className="pb-6">
          {!recorded
            ? `${captureText.notRecorded}. QA sent only a screenshot.`
            : moments.length === 0
              ? "Nothing happened in this recording."
              : "This recording has none of these."}
        </CardContent>
      ) : (
        <EventList
          ref={list}
          className="max-h-[28rem] overflow-y-auto"
          moments={shown}
          selected={selected?.key}
          onSelect={(moment) => recording.goTo(moment.atMs, moment.key)}
        />
      )}
      {(loading || failed) && (
        <CardContent className="text-muted-foreground pb-4 text-sm">
          <Unfinished recording={recording} />
        </CardContent>
      )}
    </Card>
  );
}

/** Says that the list is not whole, so that nobody takes a gap for an answer. */
export function Unfinished({ recording }: { recording: Recording }) {
  const { moments, total, loading, failed } = recording;
  if (!loading && !failed) return null;
  return (
    <output>
      {loading
        ? `Loading the rest. This is ${moments.length} of ${total}.`
        : `The rest did not load. This is ${moments.length} of ${total}, and some in between are missing.`}
    </output>
  );
}
