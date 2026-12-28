"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Map as MapIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWatch, type useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AreaValue } from "@/components/shared/area-value";
import { MappingDialog } from "@/components/map/mapping-dialog";
import { useAreaCentre } from "@/components/map/use-area-centre";
import type { GpsFix } from "@/components/map/use-gps-fix";
import { isPolygon, polygonAreaM2 } from "@/lib/geo";
import type { GeoJsonPolygon } from "@/lib/types";
import type { FormValues } from "./record-form-dialog";

const LocatorMap = dynamic(() => import("@/components/map/locator-map").then((m) => m.LocatorMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export type MappingTargets = {
  latField?: string;
  lngField?: string;
  areaField: string;
  accuracyField?: string;
  altitudeField?: string;
  altitudeSourceField?: string;
  /** Moves the map to the district (or region) picked in these fields. */
  regionField?: string;
  districtField?: string;
  /** Where to start when nothing is mapped yet (a block starts at its plot). */
  start?: { lat: number; lng: number } | null;
  /** Only the boundary (blocks): no centre point or altitude. */
  boundaryOnly?: boolean;
};

const parse = (v: FormValues[string]): GeoJsonPolygon | null => {
  if (typeof v !== "string" || !v) return null;
  try {
    const g = JSON.parse(v) as unknown;
    return isPolygon(g) ? g : null;
  } catch {
    return null;
  }
};
const n = (v: FormValues[string]) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Map summary in a form, with a button that opens the mapping window. The
 * area is worked out from the boundary (geodesic), the altitude is measured
 * (device GPS, else the elevation model): neither is typed.
 */
export function MappingField({
  id,
  spec,
  form,
  disabled,
}: {
  id: string;
  spec: { name: string } & MappingTargets;
  form: ReturnType<typeof useForm<FormValues>>;
  disabled: boolean;
}) {
  const t = useTranslations("map");
  const [open, setOpen] = useState(false);
  const [altBusy, setAltBusy] = useState(false);
  const [altError, setAltError] = useState(false);
  const values = useWatch({ control: form.control }) as FormValues;
  const boundary = parse(values[spec.name]);
  const lat = spec.latField ? n(values[spec.latField]) : null;
  const lng = spec.lngField ? n(values[spec.lngField]) : null;
  const accuracy = spec.accuracyField ? n(values[spec.accuracyField]) : null;
  const altitude = spec.altitudeField ? n(values[spec.altitudeField]) : null;
  const altSource = spec.altitudeSourceField ? String(values[spec.altitudeSourceField] ?? "") : "";
  const area = spec.areaField ? n(values[spec.areaField]) : null;
  const districtId = spec.districtField ? n(values[spec.districtField]) : null;
  const regionId = spec.regionField ? n(values[spec.regionField]) : null;
  const centre = useAreaCentre(districtId ? "district" : regionId ? "region" : null, districtId ?? regionId);
  const focus = spec.start ? { ...spec.start, zoom: 16 } : (centre.data ?? null);
  const [fix, setFix] = useState<GpsFix | null>(null);

  const set = (name: string | undefined, v: string) => {
    if (name) form.setValue(name, v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  };

  const measureAltitude = async (pLat: number, pLng: number, gpsFix: GpsFix | null) => {
    if (spec.boundaryOnly || !spec.altitudeField) return;
    setAltError(false);
    // The device's own reading, when it gave one for this point.
    if (gpsFix && gpsFix.altitude !== null && gpsFix.lat === pLat && gpsFix.lng === pLng) {
      set(spec.altitudeField, String(gpsFix.altitude));
      set(spec.altitudeSourceField, "gps");
      return;
    }
    setAltBusy(true);
    try {
      const res = await fetch(`/api/v1/geo/elevation?lat=${pLat}&lng=${pLng}`);
      if (!res.ok) throw new Error("elevation");
      const body = (await res.json()) as { data: { altitude_m: number } };
      set(spec.altitudeField, String(body.data.altitude_m));
      set(spec.altitudeSourceField, "elevation_model");
    } catch {
      set(spec.altitudeField, "");
      set(spec.altitudeSourceField, "");
      setAltError(true);
    } finally {
      setAltBusy(false);
    }
  };

  return (
    <div id={id} className="grid gap-3 lg:grid-cols-[1fr_16rem]">
      <div className="h-56">
        <LocatorMap boundary={boundary} lat={lat} lng={lng} focus={focus} />
      </div>
      <div className="flex flex-col gap-3 text-sm">
        <Button type="button" onClick={() => setOpen(true)} disabled={disabled}>
          <MapIcon aria-hidden />
          {boundary || lat !== null ? t("mapping.change") : spec.boundaryOnly ? t("mapping.drawBlock") : t("mapping.mapPlot")}
        </Button>
        <dl className="space-y-1.5 text-xs">
          {!spec.boundaryOnly ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("mapping.centreLabel")}</dt>
              <dd className="text-right tabular-nums">{lat !== null && lng !== null ? `${lat}, ${lng}` : t("mapping.notYet")}</dd>
            </div>
          ) : null}
          {!spec.boundaryOnly && accuracy !== null ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("mapping.accuracyLabel")}</dt>
              <dd className="tabular-nums">{t("mapping.metres", { m: accuracy })}</dd>
            </div>
          ) : null}
          {!spec.boundaryOnly && spec.altitudeField ? (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("mapping.altitudeLabel")}</dt>
              <dd className="text-right tabular-nums">
                {altBusy
                  ? t("mapping.measuring")
                  : altitude !== null
                    ? `${t("mapping.metres", { m: altitude })} (${t(altSource === "gps" ? "mapping.fromGps" : "mapping.fromModel")})`
                    : t("mapping.notYet")}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{t("mapping.areaLabel")}</dt>
            <dd>{area !== null ? <AreaValue m2={area} /> : t("mapping.notYet")}</dd>
          </div>
        </dl>
        {altError ? (
          <p className="rounded-md bg-danger-bg p-2 text-xs text-danger">
            {t("mapping.altitudeFailed")}{" "}
            {lat !== null && lng !== null ? (
              <button type="button" className="font-medium underline" onClick={() => void measureAltitude(lat, lng, fix)}>
                {t("mapping.retry")}
              </button>
            ) : null}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">{t("mapping.measuredHint")}</p>
      </div>
      <MappingDialog
        open={open}
        onOpenChange={setOpen}
        title={spec.boundaryOnly ? t("mapping.drawBlock") : t("mapping.mapPlot")}
        value={{ boundary, lat: spec.boundaryOnly ? null : lat, lng: spec.boundaryOnly ? null : lng, accuracy }}
        focus={focus ? [focus.lng, focus.lat] : null}
        focusZoom={focus?.zoom ?? 12}
        onFix={setFix}
        hideGps={spec.boundaryOnly}
        onDone={(next) => {
          set(spec.name, next.boundary ? JSON.stringify(next.boundary) : "");
          const m2 = polygonAreaM2(next.boundary);
          set(spec.areaField, m2 > 0 ? m2.toFixed(2) : "");
          if (spec.boundaryOnly) return;
          const moved = next.lat !== lat || next.lng !== lng;
          set(spec.latField, next.lat === null ? "" : String(next.lat));
          set(spec.lngField, next.lng === null ? "" : String(next.lng));
          set(spec.accuracyField, next.accuracy == null ? "" : String(next.accuracy));
          if (next.lat !== null && next.lng !== null && (moved || altitude === null)) void measureAltitude(next.lat, next.lng, fix);
        }}
      />
    </div>
  );
}
