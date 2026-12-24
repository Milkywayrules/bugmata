import type { Step } from "@usetarsee/contract";
import { EyeOff } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { clock, describeStep, namesIn } from "../lib/moments.ts";
import { Button } from "./button.tsx";

const NO_OPTIONS: ReadonlyMap<number, boolean> = new Map();

/** Some actions, such as scrolling, read well without a name. Here QA has to see it. */
function withName(step: Step) {
  if (!step.name) return describeStep(step);
  const text = describeStep(step);
  return text.includes(`"${step.name}"`) ? text : `${text}: "${step.name}"`;
}

/**
 * Shows QA the name of everything they clicked, before a capture leaves the
 * browser. The filter for secrets cannot tell a customer's name from a label.
 */
export function NameCheck({
  steps,
  hidden,
  onToggle,
  options = NO_OPTIONS,
  onReveal,
  className,
}: {
  steps: readonly Step[] | null;
  /** Positions in `steps` to send with `name_removed` and without `name`. */
  hidden: ReadonlySet<number>;
  onToggle: (at: number) => void;
  /**
   * Positions of the steps with a chosen option that QA can reveal, and whether they did.
   * A revealed one is in its step as `chosen`. Hiding the name has to hide it too.
   */
  options?: ReadonlyMap<number, boolean>;
  onReveal?: (at: number) => void;
  className?: string;
}) {
  const named = new Set(namesIn(steps).map(({ at }) => at));
  const lines = (steps ?? []).flatMap((step, at) =>
    named.has(at) || options.has(at) ? [{ at, step }] : [],
  );
  return (
    <ul data-slot="name-check" className={cn("border-border rounded-lg border", className)}>
      {lines.map(({ at, step }) => {
        const isRevealed = options.get(at);
        const isHidden = hidden.has(at);
        return (
          <li
            key={at}
            className="border-border flex min-h-12 flex-wrap items-center justify-end gap-3 px-3 py-1.5 text-sm not-first:border-t"
          >
            <span className="font-mono">{clock(step.t_ms)}</span>
            <span
              className="min-w-32 flex-1 wrap-anywhere"
              // Says the option that a button far behind it shows.
              aria-live={isRevealed === undefined ? undefined : "polite"}
            >
              {isHidden ? (
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <EyeOff className="size-4" aria-hidden /> Name hidden
                </span>
              ) : (
                withName(step)
              )}
            </span>
            {isRevealed !== undefined && !isHidden && (
              <Button variant="outline" size="sm" onClick={() => onReveal?.(at)}>
                {isRevealed ? "Hide option" : "Show option"}
                <span className="sr-only">
                  {` chosen${step.name ? ` in "${step.name}"` : ""} at ${clock(step.t_ms)}`}
                </span>
              </Button>
            )}
            {/* The same button stays in place, so the keyboard does not lose its spot. */}
            {named.has(at) && (
              <Button variant="outline" size="sm" onClick={() => onToggle(at)}>
                {isHidden ? "Undo" : isRevealed === undefined ? "Hide" : "Hide name"}
                <span className="sr-only">
                  {isHidden
                    ? ` hiding the name at ${clock(step.t_ms)}`
                    : `${isRevealed === undefined ? " the name" : ""} "${step.name}"`}
                </span>
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
