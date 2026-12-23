import { Slider } from "@base-ui/react/slider";
import { useMemo } from "react";
import { cn } from "../lib/cn.ts";
import { clock, marksOf, momentAt, type Moment } from "../lib/moments.ts";

/**
 * Moves through a recording. The marks are only a picture: the slider speaks the
 * time and what happened, and the event list has every moment as text.
 */
export function Timeline({
  moments,
  durationMs,
  valueMs,
  onChange,
  className,
}: {
  moments: readonly Moment[];
  durationMs: number;
  valueMs: number;
  onChange: (ms: number) => void;
  className?: string;
}) {
  const end = Math.max(1, durationMs);
  const marks = useMemo(() => marksOf(moments, end), [moments, end]);
  return (
    <Slider.Root
      data-slot="timeline"
      value={Math.min(valueMs, end)}
      max={end}
      step={100}
      largeStep={1000}
      onValueChange={onChange}
      thumbAlignment="edge"
      className={cn("w-full", className)}
    >
      <Slider.Control className="flex h-14 cursor-pointer touch-none items-center select-none">
        <Slider.Track className="bg-input relative h-1.5 w-full rounded-full">
          <Slider.Indicator className="bg-foreground rounded-full" />
          {/* Bugs sit above the line, where the handle cannot cover them. */}
          {marks.map((moment) => (
            <span
              key={moment.key}
              aria-hidden
              data-failed={moment.failed || undefined}
              style={{ left: `${Math.min(100, (moment.atMs / end) * 100)}%` }}
              className="border-foreground bg-background data-failed:bg-bug pointer-events-none absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 data-failed:-top-4.5 data-failed:size-3.5 data-failed:rotate-45 data-failed:rounded-[3px]"
            />
          ))}
          <Slider.Thumb
            aria-label="Time in the recording"
            getAriaValueText={(_, value) => {
              const moment = momentAt(moments, value);
              return `${clock(value)} of ${clock(end)}${moment ? `, ${moment.text}` : ""}`;
            }}
            className="border-foreground bg-primary z-2 h-7 w-3 rounded-[6px] border-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring"
          />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}
