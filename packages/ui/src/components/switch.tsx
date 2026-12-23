import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "../lib/cn.ts";

/** For a setting that applies at once. Use a checkbox when a form is sent later. */
export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "border-input bg-background data-checked:border-foreground data-checked:bg-foreground group/switch inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 p-0.5 transition-colors data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-input group-data-checked/switch:bg-background block size-5 rounded-full transition-[translate,background-color] data-checked:translate-x-5"
      />
    </SwitchPrimitive.Root>
  );
}
