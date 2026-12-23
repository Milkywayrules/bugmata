import type { Asset } from "@usetarsee/contract/client";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@usetarsee/ui/button";
import { problemText } from "@usetarsee/ui/text";
import { type RefObject, useRef, useState } from "react";
import { assetLinkQuery } from "../lib/queries.ts";
import { formatWhen } from "./when.tsx";

interface VideoControl {
  ref: RefObject<HTMLVideoElement | null>;
  follow: (element: HTMLVideoElement) => void;
  restorePlace: (element: HTMLVideoElement) => void;
}

/** The pictures and the video of one capture or handover, one at a time. */
export function Visuals({
  assets,
  label,
  video,
}: {
  assets: readonly Asset[];
  /** Says whose pictures these are, for people who cannot see them. */
  label: string;
  video?: VideoControl;
}) {
  const [picked, setPicked] = useState<string>();
  // The last screenshot was taken when QA stopped, so it most likely shows the bug.
  const shown =
    assets.find(({ id }) => id === picked) ??
    assets.find(({ kind }) => kind === "video") ??
    assets.at(-1);
  if (!shown) return null;
  const nameOf = (asset: Asset) => {
    const same = assets.filter(({ kind }) => kind === asset.kind);
    const kind = asset.kind === "video" ? "Video" : "Screenshot";
    return same.length > 1 ? `${kind} ${same.indexOf(asset) + 1}` : kind;
  };
  return (
    <div className="space-y-3">
      <FocusKeeper>
        <AssetView
          key={shown.id}
          asset={shown}
          name={`${label}: ${nameOf(shown)}`}
          {...(video && { video })}
        />
      </FocusKeeper>
      {assets.length > 1 && (
        <fieldset aria-label={`${label}: pictures and video`} className="flex flex-wrap gap-2">
          {assets.map((asset) => (
            <Button
              key={asset.id}
              size="sm"
              variant={asset === shown ? "secondary" : "ghost"}
              aria-pressed={asset === shown}
              className="aria-pressed:border-foreground"
              onClick={() => setPicked(asset.id)}
            >
              {nameOf(asset)}
            </Button>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function AssetView({ asset, name, video }: { asset: Asset; name: string; video?: VideoControl }) {
  const resumeAt = useRef(0);
  const [broken, setBroken] = useState<string>();
  // One new link for each failure. A file that fails again is not helped by another.
  const renewed = useRef(false);
  const link = useQuery({ ...assetLinkQuery(asset.id), enabled: asset.state === "ready" });
  if (asset.gone) return <Notice>{problemText.fileGone(formatWhen(asset.gone.since))}</Notice>;
  if (asset.state !== "ready") return <Notice>This file is still being uploaded.</Notice>;
  if (link.isError || (link.data && broken === link.data.url)) {
    return (
      <Notice>
        <span role="alert">This file could not load.</span>
        <Button
          variant="outline"
          size="sm"
          onClick={(event) => {
            keepFocus(event.currentTarget);
            renewed.current = false;
            setBroken(undefined);
            void link.refetch();
          }}
        >
          Try again
        </Button>
      </Notice>
    );
  }
  if (!link.data) return <Notice>Loading…</Notice>;
  const { url, expires_at } = link.data;
  const className = "bg-sidebar max-h-[32rem] w-full rounded-lg border object-contain";
  const fail = () => {
    // The link has run out. Get a new one, and go on from the same moment.
    if (Date.parse(expires_at) <= Date.now() && !renewed.current) {
      renewed.current = true;
      void link.refetch();
    } else setBroken(url);
  };
  if (asset.kind !== "video") {
    return <img src={url} alt={name} className={className} onError={fail} />;
  }
  return (
    // A recording of a bug has no captions that we could show. The event list is its text form.
    // oxlint-disable-next-line jsx-a11y/media-has-caption
    <video
      ref={video?.ref}
      src={url}
      controls
      preload="metadata"
      aria-label={name}
      className={className}
      onError={(event) => {
        resumeAt.current = event.currentTarget.currentTime;
        fail();
      }}
      onLoadedMetadata={(event) => {
        renewed.current = false;
        if (video) video.restorePlace(event.currentTarget);
        else event.currentTarget.currentTime = resumeAt.current;
      }}
      onTimeUpdate={(event) => video?.follow(event.currentTarget)}
    />
  );
}

/** Stays while its content loads again, and holds the focus of a button that goes away. */
export const FocusKeeper = ({ children }: { children: React.ReactNode }) => (
  <div data-keeps-focus tabIndex={-1} className="space-y-4">
    {children}
  </div>
);
export const keepFocus = (button: HTMLElement) =>
  button.closest<HTMLElement>("[data-keeps-focus]")?.focus();

export const Notice = ({ children }: { children: React.ReactNode }) => (
  <div className="bg-sidebar text-sidebar-foreground flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg border p-6 text-center">
    {children}
  </div>
);
