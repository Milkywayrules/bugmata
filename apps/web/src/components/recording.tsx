import type { Report } from "@usetarsee/contract/client";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { EventList } from "@usetarsee/ui/event-list";
import { momentAt, momentsOf } from "@usetarsee/ui/moments";
import { captureText } from "@usetarsee/ui/text";
import { Timeline } from "@usetarsee/ui/timeline";
import { useMemo, useRef, useState } from "react";
import { assetLinkQuery, entriesQuery } from "../lib/queries.ts";
import { When } from "./when.tsx";

type Asset = Report["capture"]["assets"][number];

/** Everything in a capture, on one clock. */
export function useRecording(report: Report) {
  const { page } = report.untrusted;
  const lists = [page.steps, page.network, page.logs];
  const isPart = lists.some((list) => list && list.total > list.entries.length);
  const all = useQuery({ ...entriesQuery(report.capture.id), enabled: isPart });
  const moments = useMemo(
    () =>
      momentsOf({
        steps: page.steps && (all.data?.steps ?? page.steps.entries),
        network: page.network && (all.data?.network ?? page.network.entries),
        logs: page.logs && (all.data?.logs ?? page.logs.entries),
      }),
    [page, all.data],
  );
  const total = lists.reduce((sum, list) => sum + (list?.total ?? 0), 0);

  const video = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState<{ atMs: number; key?: string }>({ atMs: 0 });
  const videoStart = report.capture.assets.find(({ kind }) => kind === "video")?.start_ms ?? 0;
  // Several moments can share one time, so a click has to remember which one it was.
  const selected =
    moments.find(({ key }) => key === position.key) ?? momentAt(moments, position.atMs);

  return {
    moments,
    selected,
    atMs: position.atMs,
    recorded: lists.some(Boolean),
    total,
    loading: isPart && all.isPending,
    failed: all.isError,
    video,
    goTo(atMs: number, key?: string) {
      setPosition(key ? { atMs, key } : { atMs });
      if (video.current) video.current.currentTime = Math.max(0, atMs - videoStart) / 1000;
    },
    /** The video moved by itself, so only follow it. */
    follow(seconds: number) {
      const atMs = Math.round(videoStart + seconds * 1000);
      setPosition((now) => (Math.abs(now.atMs - atMs) < 250 ? now : { atMs }));
    },
  };
}
type Recording = ReturnType<typeof useRecording>;

export function Player({ report, recording }: { report: Report; recording: Recording }) {
  const { qa } = report.untrusted;
  const { assets, duration_ms } = report.capture;
  const screenshots = assets.filter(({ kind }) => kind !== "video");
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        {assets.map((asset) =>
          asset.kind === "video" ? (
            <AssetView key={asset.id} asset={asset} name="Video" recording={recording} />
          ) : (
            <AssetView
              key={asset.id}
              asset={asset}
              name={`Screenshot ${screenshots.indexOf(asset) + 1}`}
            />
          ),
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
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-bold">Expected</dt>
            <dd className="wrap-anywhere whitespace-pre-wrap">{qa.expected}</dd>
          </div>
          <div>
            <dt className="font-bold">What happened</dt>
            <dd className="wrap-anywhere whitespace-pre-wrap">{qa.actual}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function Events({ recording }: { recording: Recording }) {
  const { moments, total, recorded, loading, failed } = recording;
  return (
    <Card data-tour="events" className="gap-3 pb-0">
      <CardHeader>
        <CardTitle level={2}>Events</CardTitle>
      </CardHeader>
      {moments.length === 0 ? (
        <CardContent className="pb-6">
          {recorded ? "Nothing happened in this recording." : `${captureText.notRecorded}.`}
        </CardContent>
      ) : (
        <EventList
          className="max-h-[36rem] overflow-y-auto"
          moments={moments}
          selected={recording.selected?.key}
          onSelect={(moment) => recording.goTo(moment.atMs, moment.key)}
        />
      )}
      {(loading || failed) && (
        <CardContent className="text-muted-foreground pb-4 text-sm">
          <output>
            {loading
              ? `Loading the rest. This is ${moments.length} of ${total}.`
              : `The rest did not load. This is ${moments.length} of ${total}, and some in between are missing.`}
          </output>
        </CardContent>
      )}
    </Card>
  );
}

function AssetView({
  asset,
  name,
  recording,
}: {
  asset: Asset;
  name: string;
  recording?: Recording;
}) {
  const resumeAt = useRef(0);
  const link = useQuery({ ...assetLinkQuery(asset.id), enabled: asset.state === "ready" });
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
  return recording ? (
    // A recording of a bug has no captions that we could show. The event list is its text form.
    // oxlint-disable-next-line jsx-a11y/media-has-caption
    <video
      ref={recording.video}
      src={link.data.url}
      controls
      preload="metadata"
      aria-label={name}
      className="w-full rounded-lg border"
      onError={(event) => {
        // The link has run out. Get a new one, and go on from the same moment.
        if (Date.parse(link.data.expires_at) > Date.now()) return;
        resumeAt.current = event.currentTarget.currentTime;
        void link.refetch();
      }}
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = resumeAt.current;
      }}
      onTimeUpdate={(event) => recording.follow(event.currentTarget.currentTime)}
    />
  ) : (
    <img src={link.data.url} alt={name} className="rounded-lg border" />
  );
}
