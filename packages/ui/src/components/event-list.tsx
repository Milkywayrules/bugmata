import { memo, useCallback, useLayoutEffect, useRef } from "react";
import { CircleAlert, MousePointerClick, Network, Terminal } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { clock, type Moment } from "../lib/moments.ts";

const KIND = {
  step: { icon: MousePointerClick, label: "Action" },
  request: { icon: Network, label: "Request" },
  log: { icon: Terminal, label: "Console" },
};

/** Everything that happened, on one clock. It is also the text form of the recording. */
export function EventList({
  moments,
  selected,
  onSelect,
  className,
  ...props
}: Omit<React.ComponentProps<"ol">, "onSelect"> & {
  moments: readonly Moment[];
  /** The key of the moment that the recording is at. */
  selected?: string | undefined;
  onSelect: (moment: Moment) => void;
}) {
  // One function for every row, so that a new onSelect does not draw them all again.
  const latest = useRef(onSelect);
  useLayoutEffect(() => {
    latest.current = onSelect;
  });
  const select = useCallback((moment: Moment) => latest.current(moment), []);
  return (
    <ol data-slot="event-list" className={cn("flex flex-col", className)} {...props}>
      {moments.map((moment) => (
        <Row
          key={moment.key}
          moment={moment}
          isSelected={moment.key === selected}
          onSelect={select}
        />
      ))}
    </ol>
  );
}

/** Kept as it is while the recording plays, because a long one has thousands. */
const Row = memo(function Row({
  moment,
  isSelected,
  onSelect,
}: {
  moment: Moment;
  isSelected: boolean;
  onSelect: (moment: Moment) => void;
}) {
  const { icon: Icon, label } = KIND[moment.kind];
  return (
    // The browser skips the rows out of view. Without shrink-0 those have no
    // height in a list that scrolls, and it jumps.
    <li className="shrink-0 [contain-intrinsic-size:auto_3rem] [content-visibility:auto]">
      <button
        type="button"
        aria-current={isSelected ? "true" : undefined}
        onClick={() => onSelect(moment)}
        className="border-border hover:bg-muted aria-[current]:bg-muted flex min-h-12 w-full items-center gap-3 border-t border-l-5 border-l-transparent px-4 py-2 text-left text-sm transition-colors -outline-offset-3! aria-[current]:border-l-foreground aria-[current]:font-bold"
      >
        <span className="font-mono">{clock(moment.atMs)}</span>
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <span className="sr-only">{label}:</span>
        <span className={cn("min-w-0 flex-1 wrap-anywhere", moment.kind !== "step" && "font-mono")}>
          {moment.text}
        </span>
        {moment.failed && (
          <span className="text-destructive flex items-center gap-1 text-xs font-bold">
            <CircleAlert className="size-4" aria-hidden /> Error
          </span>
        )}
      </button>
    </li>
  );
});
