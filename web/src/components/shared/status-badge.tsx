import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "info" | "danger" | "neutral";

const dot: Record<StatusTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground",
};

/** Status label with a coloured dot. Never relies on colour alone. */
export function StatusBadge({ tone, children, className }: { tone: StatusTone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant={tone} className={cn("gap-1.5", className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", dot[tone])} />
      {children}
    </Badge>
  );
}
