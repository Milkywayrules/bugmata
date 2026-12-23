import type { Step } from "@usetarsee/contract";
import { EyeOff } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { clock, describeStep, namesIn } from "../lib/moments.ts";
import { Button } from "./button.tsx";

/** Some actions, such as scrolling, read well without a name. Here QA has to see it. */
function withName(step: Step) {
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
  className,
}: {
  steps: readonly Step[] | null;
  /** Positions in `steps` to send with `name_removed` and without `name`. */
  hidden: ReadonlySet<number>;
  onToggle: (at: number) => void;
  className?: string;
}) {
  return (
    <ul data-slot="name-check" className={cn("border-border rounded-lg border", className)}>
      {namesIn(steps).map(({ at, step }) => {
        const isHidden = hidden.has(at);
        return (
          <li
            key={at}
            className="border-border flex min-h-12 items-center gap-3 px-3 py-1.5 text-sm not-first:border-t"
          >
            <span className="font-mono">{clock(step.t_ms)}</span>
            <span className="min-w-0 flex-1 wrap-anywhere">
              {isHidden ? (
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <EyeOff className="size-4" aria-hidden /> Name hidden
                </span>
              ) : (
                withName(step)
              )}
            </span>
            {/* The same button stays in place, so the keyboard does not lose its spot. */}
            <Button variant="outline" size="sm" onClick={() => onToggle(at)}>
              {isHidden ? "Undo" : "Hide"}
              <span className="sr-only">
                {isHidden ? ` hiding the name at ${clock(step.t_ms)}` : ` the name "${step.name}"`}
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
