"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWatch, type useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PointPickerDialog, type PickedPoint } from "@/components/map/point-picker-dialog";
import { useAreaCentre } from "@/components/map/use-area-centre";
import type { FormValues } from "./record-form-dialog";

const LocatorMap = dynamic(() => import("@/components/map/locator-map").then((m) => m.LocatorMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export type PointTargets = {
  /** The field this spec is named after holds the latitude. */
  lngField: string;
  accuracyField?: string;
  sourceField?: string;
  regionField?: string;
  districtField?: string;
  /** Shown above the button and in the window, e.g. where to stand. */
  help: string;
};

const n = (v: FormValues[string]) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * One location in a form: a small map, the coordinates, the GPS accuracy and
 * a "Capture location" button that opens the point picker (GPS, a pin on the
 * map, or an address search). Coordinates are never typed.
 */
export function PointField({
  id,
  spec,
  form,
  disabled,
}: {
  id: string;
  spec: { name: string; label: string } & PointTargets;
  form: ReturnType<typeof useForm<FormValues>>;
  disabled: boolean;
}) {
  const t = useTranslations("map");
  const [open, setOpen] = useState(false);
  const values = useWatch({ control: form.control }) as FormValues;
  const lat = n(values[spec.name]);
  const lng = n(values[spec.lngField]);
  const accuracy = spec.accuracyField ? n(values[spec.accuracyField]) : null;
  const source = spec.sourceField ? String(values[spec.sourceField] ?? "") : "";
  const districtId = spec.districtField ? n(values[spec.districtField]) : null;
  const regionId = spec.regionField ? n(values[spec.regionField]) : null;
  const centre = useAreaCentre(districtId ? "district" : regionId ? "region" : null, districtId ?? regionId);
  const initial: PickedPoint | null =
    lat !== null && lng !== null ? { lat, lng, accuracy, source: source === "map" || source === "address" ? source : "gps" } : null;

  const set = (name: string | undefined, v: string) => {
    if (name) form.setValue(name, v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  };

  const pick = (p: PickedPoint) => {
    set(spec.name, String(p.lat));
    set(spec.lngField, String(p.lng));
    set(spec.accuracyField, p.source === "gps" && p.accuracy !== null ? String(p.accuracy) : "");
    set(spec.sourceField, p.source);
  };

  return (
    <div id={id} className="grid gap-3 lg:grid-cols-[1fr_16rem]">
      <div className="h-48">
        <LocatorMap boundary={null} lat={lat} lng={lng} focus={centre.data ?? null} />
      </div>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-xs text-muted-foreground">{spec.help}</p>
        <Button type="button" onClick={() => setOpen(true)} disabled={disabled}>
          <MapPin aria-hidden />
          {lat !== null ? t("point.change") : t("point.capture")}
        </Button>
        <dl className="space-y-1.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{t("mapping.centreLabel")}</dt>
            <dd className="text-right tabular-nums">{lat !== null && lng !== null ? `${lat}, ${lng}` : t("mapping.notYet")}</dd>
          </div>
          {lat !== null ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("point.sourceLabel")}</dt>
              <dd>{t(`point.sources.${source === "map" || source === "address" ? source : "gps"}`)}</dd>
            </div>
          ) : null}
          {accuracy !== null ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("mapping.accuracyLabel")}</dt>
              <dd className="tabular-nums">{t("mapping.metres", { m: accuracy })}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <PointPickerDialog
        open={open}
        onOpenChange={setOpen}
        initial={initial}
        focus={centre.data ?? null}
        onPick={pick}
        title={spec.label}
        hint={spec.help}
      />
    </div>
  );
}
