import { TZ_CREDIT } from "@/lib/locations/tz-api";
import { cn } from "@/lib/utils";

/** The credit the Tanzania Locations API's terms ask for, wherever its data is shown. */
export function TzCredit({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <a href={TZ_CREDIT.href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
        {TZ_CREDIT.text}
      </a>
    </p>
  );
}
