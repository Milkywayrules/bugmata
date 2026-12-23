import { cn } from "../lib/cn.ts";

import { Loader2Icon } from "lucide-react";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      className={cn("size-4 animate-spin", className)}
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      {...props}
    />
  );
}

export { Spinner };
