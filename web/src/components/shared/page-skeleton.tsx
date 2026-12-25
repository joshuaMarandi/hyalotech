import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading shapes that match the page types: list, dashboard, record and form. */
export function PageSkeleton({ kind = "list", cards = 0 }: { kind?: "list" | "dashboard" | "record" | "form"; cards?: number }) {
  if (kind === "dashboard") {
    return (
      <div className="space-y-6" aria-busy>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  if (kind === "record" || kind === "form") {
    return (
      <div className="space-y-6" aria-busy>
        <div className="flex justify-end gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
        <Card className="space-y-4 p-6">
          {Array.from({ length: 3 }, (_, s) => (
            <div key={s} className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-5 w-full max-w-48" />
                </div>
              ))}
            </div>
          ))}
        </Card>
      </div>
    );
  }
  return (
    <div className="space-y-6" aria-busy>
      <div className="flex justify-end">
        <Skeleton className="h-9 w-32" />
      </div>
      {cards > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: cards }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : null}
      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex gap-2 border-b p-3">
          <Skeleton className="h-9 w-full max-w-xs" />
          <Skeleton className="ml-auto h-8 w-24" />
          <Skeleton className="h-8 w-24" />
        </div>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex gap-4 border-b px-4 py-3 last:border-0">
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="h-4 w-1/5" />
            <Skeleton className="h-4 w-1/6" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </Card>
    </div>
  );
}
