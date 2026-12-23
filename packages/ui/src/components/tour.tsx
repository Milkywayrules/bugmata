import { Popover } from "@base-ui/react/popover";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../lib/cn.ts";
import { Button } from "./button.tsx";

export interface TourStep {
  /** Matches `data-tour="…"` on the element to highlight. */
  target: string;
  title: string;
  text: string;
  side?: "top" | "bottom" | "left" | "right";
}

export interface TourResult {
  /** `unavailable`: nothing to point at, so do not remember this one. */
  outcome: "completed" | "skipped" | "unavailable";
  /** The target of the last step that was on screen. */
  lastStep?: string;
}

function findTarget(step: TourStep): HTMLElement | undefined {
  const found = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(step.target)}"]`);
  return [...found].find((element) => element.checkVisibility({ visibilityProperty: true }));
}

/** Leaves no room for the card above or below it, such as a long list on a phone. */
const isTall = (element: HTMLElement) => element.offsetHeight > window.innerHeight - 560;

/** Follows an element while the page scrolls or changes size. */
function useRect(element: HTMLElement | undefined) {
  const [rect, setRect] = useState<DOMRect>();
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => setRect(element.getBoundingClientRect());
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(document.documentElement);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [element]);
  return element && rect;
}

/**
 * Points at one part of the screen at a time. Start it from a click, never by
 * itself. It holds the focus, and gives it back when it ends.
 */
export function Tour({
  steps,
  open,
  onEnd,
}: {
  steps: readonly TourStep[];
  open: boolean;
  /** Called once per run. Save the result, so that the offer does not come back. */
  onEnd: (result: TourResult) => void;
}) {
  // Each run starts fresh at the first step.
  return open ? <TourRun steps={steps} onEnd={onEnd} /> : null;
}

function TourRun({
  steps,
  onEnd,
}: {
  steps: readonly TourStep[];
  onEnd: (result: TourResult) => void;
}) {
  const [at, setAt] = useState<number>();
  const [element, setElement] = useState<HTMLElement>();
  // Movement explains a click, but it only slows down someone on the keyboard.
  const [slide, setSlide] = useState(false);
  const nextButton = useRef<HTMLButtonElement>(null);
  const ended = useRef(false);
  const rect = useRect(element);

  const end = useCallback(
    (outcome: TourResult["outcome"], step?: TourStep) => {
      if (ended.current) return;
      ended.current = true;
      onEnd(step ? { outcome, lastStep: step.target } : { outcome });
    },
    [onEnd],
  );

  /** Goes to the nearest step that has something to point at. */
  const go = useCallback(
    (from: number, direction: 1 | -1, current?: TourStep) => {
      for (let next = from; next >= 0 && next < steps.length; next += direction) {
        const target = findTarget(steps[next]!);
        if (!target) continue;
        target.scrollIntoView({
          block: isTall(target) ? "start" : "center",
          inline: "nearest",
          behavior: "instant",
        });
        setElement(target);
        setAt(next);
        return;
      }
      if (direction === 1) end(current ? "completed" : "unavailable", current);
    },
    [steps, end],
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    go(0, 1);
  }, [go]);

  // The Back button goes away on the first step. Without this, focus goes with it.
  useEffect(() => {
    if (at !== undefined && document.activeElement === document.body) nextButton.current?.focus();
  }, [at]);

  const step = at === undefined ? undefined : steps[at];
  if (at === undefined || !step || !element) return null;

  // Only steps that can be shown count, so that "2 of 4" is always true.
  const shown = steps.filter((each) => each === step || findTarget(each));
  const position = shown.indexOf(step);
  const isLast = position === shown.length - 1;
  const move = (direction: 1 | -1, byKeyboard: boolean) => {
    setSlide(!byKeyboard);
    go(at + direction, direction, step);
  };

  return (
    <Popover.Root
      open
      modal
      onOpenChange={(open, { reason }) => {
        // A click next to the card is often a slip, so only Esc and Skip end the tour.
        if (!open && (reason === "escape-key" || reason === "close-press")) end("skipped", step);
      }}
    >
      <Popover.Portal>
        <div aria-hidden className="fixed inset-0 z-50">
          {rect && (
            <div
              data-slot="tour-highlight"
              className={cn(
                "outline-primary absolute rounded-xl shadow-[0_0_0_200vmax_rgb(10_8_24/0.62)] outline-4",
                slide && "transition-[left,top,width,height] duration-200",
              )}
              style={{
                left: rect.left - 6,
                top: rect.top - 6,
                width: rect.width + 12,
                height: rect.height + 12,
              }}
            />
          )}
        </div>
        <Popover.Positioner
          anchor={element}
          side={step.side ?? "bottom"}
          sideOffset={18}
          collisionPadding={12}
          // Next to a tall part there may be no free side. Then the card covers some of it.
          collisionAvoidance={{ side: isTall(element) ? "shift" : "flip", align: "shift" }}
          className="z-50"
        >
          <Popover.Popup
            data-slot="tour-card"
            initialFocus={nextButton}
            onKeyDown={(event) => {
              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              if (event.key === "ArrowRight") move(1, true);
              else if (event.key === "ArrowLeft" && position > 0) move(-1, true);
              else return;
              event.preventDefault();
            }}
            className="border-foreground bg-popover text-popover-foreground data-open:animate-in data-open:fade-in-0 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-3 rounded-xl border-2 p-5 duration-200"
          >
            {/* The card stays open between steps, so a screen reader has to be told. */}
            <div aria-live="polite" aria-atomic className="flex flex-col gap-2">
              <Popover.Title className="font-heading text-xl leading-tight font-bold">
                {step.title}
              </Popover.Title>
              <Popover.Description>{step.text}</Popover.Description>
              <p className="text-muted-foreground text-sm">
                Step {position + 1} of {shown.length}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Popover.Close render={<Button variant="ghost" className="mr-auto" />}>
                Skip
              </Popover.Close>
              {position > 0 && (
                <Button variant="outline" onClick={(event) => move(-1, event.detail === 0)}>
                  Back
                </Button>
              )}
              <Button ref={nextButton} onClick={(event) => move(1, event.detail === 0)}>
                {isLast ? "Done" : "Next"}
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Offers the tour. Show it until the person takes it or says no, and then never again. */
export function TourOffer({
  title,
  text,
  onStart,
  onDismiss,
  className,
}: {
  title: string;
  text: string;
  onStart: () => void;
  onDismiss: () => void;
  className?: string;
}) {
  return (
    <section
      data-slot="tour-offer"
      aria-label={title}
      className={cn(
        "border-foreground bg-card flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border-2 px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="font-heading text-lg font-bold">{title}</p>
        <p className="text-muted-foreground">{text}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={onDismiss}>
          Not now
        </Button>
        <Button variant="outline" onClick={onStart}>
          Show me around
        </Button>
      </div>
    </section>
  );
}
