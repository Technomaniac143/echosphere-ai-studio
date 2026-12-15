import type { InterviewStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const LABELS: Record<InterviewStatus, [string, string]> = {
  planned: ["Not started", "text-muted-foreground"],
  in_progress: ["In progress", "text-brand"],
  completed: ["Completed", "text-success"],
  abandoned: ["Ended early", "text-destructive"],
};

export function StatusLabel({ status }: { status: InterviewStatus }) {
  const [label, color] = LABELS[status];
  return <span className={cn("font-medium", color)}>{label}</span>;
}
