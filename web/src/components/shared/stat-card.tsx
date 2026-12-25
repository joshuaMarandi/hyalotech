import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * A KPI card: label, value and a short note. When `href` is given the whole
 * card links to the matching filtered list.
 */
export function StatCard({
  label,
  value,
  note,
  icon: Icon,
  href,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  icon?: LucideIcon;
  href?: string;
  tone?: "warning" | "danger" | "success";
}) {
  const body = (
    <Card className={cn("h-full gap-2 p-4 transition-colors", href && "hover:border-brand-accent/50", tone === "warning" && "border-warning/50", tone === "danger" && "border-destructive/50")}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {Icon ? (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-brand-accent",
              tone === "warning" && "bg-warning-bg text-warning",
              tone === "danger" && "bg-danger-bg text-danger",
              tone === "success" && "bg-success-bg text-success",
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </div>
      <span className="text-2xl font-semibold tracking-tight text-figure tabular-nums">{value}</span>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
      {body}
    </Link>
  ) : (
    body
  );
}
