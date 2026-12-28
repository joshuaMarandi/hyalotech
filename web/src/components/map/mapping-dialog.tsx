"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { polygonAreaM2 } from "@/lib/geo";
import { useFormatArea } from "@/components/shared/area-value";
import type { BoundaryValue } from "./boundary-editor";
import type { GpsFix } from "./use-gps-fix";

const BoundaryEditor = dynamic(() => import("./boundary-editor").then((m) => m.BoundaryEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-[55svh] w-full" />,
});

/**
 * Large window for mapping a farm or plot: GPS centre point first, then the
 * corners (tapped on the map or taken by GPS), or walk the edge. Nothing is
 * kept until Done.
 */
export function MappingDialog({
  open,
  onOpenChange,
  value,
  onDone,
  focus,
  focusZoom,
  farmerId,
  title,
  onFix,
  hideGps,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: BoundaryValue;
  onDone: (next: BoundaryValue) => void;
  focus?: [number, number] | null;
  focusZoom?: number;
  farmerId?: string | null;
  title?: string;
  onFix?: (fix: GpsFix) => void;
  hideGps?: boolean;
}) {
  const t = useTranslations("map");
  const tc = useTranslations("common");
  const format = useFormatter();
  const formatArea = useFormatArea();
  const [draft, setDraft] = useState<BoundaryValue>(value);
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  // Start from the saved value each time the window opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(value);
      setSession((s) => s + 1);
    }
  }
  const m2 = polygonAreaM2(draft.boundary);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[94svh] w-[96vw] max-w-[min(96vw,72rem)] flex-col gap-4 overflow-y-auto sm:max-w-[min(96vw,72rem)]"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title ?? t("mapping.title")}</DialogTitle>
          <DialogDescription>{hideGps ? t("mapping.stepsBlock") : t("mapping.steps")}</DialogDescription>
        </DialogHeader>
        {open ? (
          <BoundaryEditor
            key={session}
            value={draft}
            onChange={setDraft}
            focus={focus}
            focusZoom={focusZoom}
            farmerId={farmerId}
            onFix={onFix}
            hideGps={hideGps}
            heightClass="h-[50svh] min-h-72"
          />
        ) : null}
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {m2 > 0 ? t("mapping.area", { area: formatArea(m2) }) : null}
            {draft.lat !== null && draft.lng !== null
              ? ` ${t("mapping.centre", { lat: format.number(draft.lat, { maximumFractionDigits: 6 }), lng: format.number(draft.lng ?? 0, { maximumFractionDigits: 6 }) })}`
              : ""}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc("cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                onDone(draft);
                onOpenChange(false);
              }}
            >
              {t("mapping.done")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
