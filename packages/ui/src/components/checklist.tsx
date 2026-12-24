import { Check } from "lucide-react";
import { cn } from "../lib/cn.ts";

export interface ChecklistItem {
  id: string;
  title: string;
  text?: string;
  done: boolean;
  optional?: boolean;
  /** What to press for this step. It stays after the tick, because it may have the focus then. */
  action?: React.ReactNode;
}

/** The first steps after signing up. Ticks come from what really happened, never from a click here. */
export function Checklist({ items, className }: { items: ChecklistItem[]; className?: string }) {
  return (
    <ol data-slot="checklist" className={cn("flex flex-col", className)}>
      {items.map((item, at) => (
        <li
          key={item.id}
          className="border-border flex flex-wrap items-center gap-x-4 gap-y-2 py-4 not-first:border-t"
        >
          <span
            aria-hidden
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full border-2 font-bold",
              item.done ? "border-success bg-success-bg text-success" : "border-foreground",
            )}
          >
            {item.done ? <Check className="size-4" strokeWidth={3} /> : at + 1}
          </span>
          <div className="min-w-0 flex-[1_1_12rem]">
            <p className="font-bold">
              {item.title}
              {item.optional && (
                <span className="text-muted-foreground font-normal"> (optional)</span>
              )}
              {item.done && <span className="text-success font-normal"> Done</span>}
            </p>
            {item.text && !item.done && (
              <p className="text-muted-foreground text-sm">{item.text}</p>
            )}
          </div>
          {item.action}
        </li>
      ))}
    </ol>
  );
}
