import type { ReportStatus as Status } from "@usetarsee/contract";
import { CircleCheck, CircleDot, CircleSlash, Terminal, User, UserCheck } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { Badge } from "./badge.tsx";

const LOOK = {
  open: { icon: CircleDot, label: "Open", color: "bg-secondary text-secondary-foreground" },
  in_progress: {
    icon: User,
    label: "Being fixed",
    color: "bg-primary text-primary-foreground",
  },
  in_cli: { icon: Terminal, label: "Being fixed in the CLI", color: "bg-ai text-ai-foreground" },
  fix_ready: { icon: UserCheck, label: "Needs a check", color: "bg-warning-bg text-warning" },
  confirmed: { icon: CircleCheck, label: "Confirmed", color: "bg-success-bg text-success" },
  closed: { icon: CircleSlash, label: "Closed", color: "bg-muted text-muted-foreground" },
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
  const look = LOOK[status === "in_progress" && viaToken ? "in_cli" : status];
  return (
    <Badge className={cn(look.color, className)}>
      <look.icon aria-hidden />
      {look.label}
    </Badge>
  );
}
