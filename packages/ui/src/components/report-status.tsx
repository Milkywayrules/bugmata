import type { ReportStatus as Status } from "@usetarsee/contract";
import { CircleCheck, CircleDot, CircleSlash, Terminal, User, UserCheck } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { statusText } from "../text.ts";
import { Badge } from "./badge.tsx";

const LOOK = {
  open: { icon: CircleDot, color: "bg-destructive-bg text-destructive" },
  in_progress: { icon: User, color: "bg-primary text-primary-foreground" },
  in_cli: { icon: Terminal, color: "bg-ai-subtle text-ai-subtle-foreground" },
  fix_ready: { icon: UserCheck, color: "bg-warning-bg text-warning" },
  confirmed: { icon: CircleCheck, color: "bg-success-bg text-success" },
  closed: { icon: CircleSlash, color: "bg-muted text-muted-foreground" },
};

/** Where a report stands and whose turn it is. */
export function ReportStatus({
  status,
  viaToken = false,
  className,
}: {
  status: Status;
  /** Accepted from the CLI. We cannot tell whether a person or their AI does the work. */
  viaToken?: boolean;
  className?: string;
}) {
  const key = status === "in_progress" && viaToken ? "in_cli" : status;
  const look = LOOK[key];
  return (
    <Badge className={cn("h-7 px-2.5 text-sm", look.color, className)}>
      <look.icon aria-hidden />
      {statusText[key]}
    </Badge>
  );
}
