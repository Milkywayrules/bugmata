import { cn } from "../lib/cn.ts";

/** One key. Put several next to each other for a combination. */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-[6px] border border-current px-1.5 font-mono text-xs font-semibold whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}
