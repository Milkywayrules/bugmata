import type { ReportStatus as Status } from "@usetarsee/contract";
import { Bot, CircleCheck, CircleDot, CircleSlash, User, UserCheck } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { Badge } from "./badge.tsx";

const LOOK = {
  open: { icon: CircleDot, label: "Open", color: "bg-secondary text-secondary-foreground" },
  by_person: {
    icon: User,
    label: "Being fixed by a person",
    color: "bg-primary text-primary-foreground",
  },
  by_ai: { icon: Bot, label: "Being fixed by AI", color: "bg-ai text-ai-foreground" },
  fix_ready: { icon: UserCheck, label: "Needs a check", color: "bg-warning-bg text-warning" },
  confirmed: { icon: CircleCheck, label: "Confirmed", color: "bg-success-bg text-success" },
  closed: { icon: CircleSlash, label: "Closed", color: "bg-muted text-muted-foreground" },
};

/** Where a report stands and whose turn it is. */
export function ReportStatus({
  status,
  viaAgent = false,
  className,
}: {
  status: Status;
  /** An AI does the work, for the person it is assigned to. */
  viaAgent?: boolean;
  className?: string;
}) {
  const look = LOOK[status === "in_progress" ? (viaAgent ? "by_ai" : "by_person") : status];
  return (
    <Badge className={cn(look.color, className)}>
      <look.icon aria-hidden />
      {look.label}
    </Badge>
  );
}
