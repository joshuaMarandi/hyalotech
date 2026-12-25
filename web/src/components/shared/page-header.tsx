import { cn } from "@/lib/utils";
import { SetPageTitle } from "@/components/layout/page-context";

/**
 * Sends the page title (and its explanation, shown on hover) to the top bar,
 * and renders only the page's action buttons, right-aligned, plus a heading
 * that appears on paper.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <>
      <SetPageTitle title={title} description={description} />
      <h1 className="hidden text-lg font-semibold print:block">{title}</h1>
      {actions ? <div className={cn("no-print flex flex-wrap items-center justify-end gap-2", className)}>{actions}</div> : null}
    </>
  );
}
