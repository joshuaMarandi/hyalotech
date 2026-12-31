"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { TzCredit } from "@/components/shared/tz-credit";
import { tzChildren, type TzItem, type TzLevel } from "@/lib/locations/tz-api";

export { TzCredit };
import { matchItem, resolvePlace, useSavedPlace, useTzItems, useTzSearch, type PlaceIds } from "@/lib/locations/use-tz";

const NONE = "__none__";
const SAVED = "__saved__";
const TYPE = "__type__";

/**
 * One level: the API's list under the parent, and which item the saved id
 * is. `picked` is a choice not saved yet (null: cleared), shown at once so
 * the level below can load without waiting for the save.
 */
export function useTzLevel(level: TzLevel, parentUrl: string | "root" | null, id: number | null, picked?: string | null) {
  const items = useTzItems(parentUrl);
  const saved = useSavedPlace(level, picked === undefined ? id : null);
  if (picked !== undefined) {
    const current = picked ? ((items.data ?? []).find((i) => i.url === picked) ?? null) : null;
    return { items, saved: null, current, url: picked };
  }
  const current = matchItem(items.data, saved.data);
  return { items, saved: saved.data ?? null, current, url: current?.url ?? null };
}

/**
 * A select of one level from the Tanzania Locations API. Picking an item
 * checks it on the server and hands back the app's ids for it.
 */
export function TzLevelSelect({
  id,
  level,
  state,
  parentUrl,
  onPicked,
  allowNone,
  disabled,
  invalid,
  extra,
  onSelect,
  seq,
}: {
  id: string;
  level: TzLevel;
  state: ReturnType<typeof useTzLevel>;
  parentUrl: string | "root" | null;
  onPicked: (ids: PlaceIds | null, item: TzItem | null) => void;
  /** Called at once with the choice, before it is saved. */
  onSelect?: (item: TzItem | null) => void;
  /** Shared by the levels of one form, so only the latest pick is applied. */
  seq?: RefObject<number>;
  allowNone?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** One more option at the end, e.g. "Not listed: type it". */
  extra?: { value: string; label: string; onPick: () => void };
}) {
  const t = useTranslations("geo");
  const qc = useQueryClient();
  const ownSeq = useRef(0);
  const counter = seq ?? ownSeq;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<TzItem | null>(null);
  const { items, saved, current } = state;
  const value = current?.url ?? (saved ? SAVED : NONE);

  const save = async (item: TzItem) => {
    const n = ++counter.current;
    setFailed(null);
    setBusy(true);
    try {
      const ids = await resolvePlace(item.url, null, qc);
      // A later pick in this form wins over this one.
      if (n === counter.current) onPicked(ids, item);
    } catch {
      if (n === counter.current) setFailed(item);
    } finally {
      setBusy(false);
    }
  };

  const pick = (v: string) => {
    setFailed(null);
    if (extra && v === extra.value) return extra.onPick();
    if (v === SAVED) return;
    if (v === NONE) {
      counter.current++;
      onSelect?.(null);
      return onPicked(null, null);
    }
    const item = (items.data ?? []).find((i) => i.url === v) ?? null;
    if (!item) return;
    onSelect?.(item);
    // Start loading the level below while the pick is saved.
    if (level !== "street") void qc.prefetchQuery({ queryKey: ["tz", item.url], queryFn: () => tzChildren(item.url), staleTime: 86_400_000 });
    void save(item);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <Select value={value} onValueChange={pick} disabled={disabled || parentUrl === null}>
          <SelectTrigger id={id} className="w-full" aria-invalid={invalid}>
            <SelectValue placeholder={t("select")} />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value={NONE}>{allowNone ?? t("select")}</SelectItem>
            {saved && !current ? <SelectItem value={SAVED}>{saved.name}</SelectItem> : null}
            {(items.data ?? []).map((o) => (
              <SelectItem key={o.url} value={o.url}>
                {o.name}
              </SelectItem>
            ))}
            {extra ? <SelectItem value={extra.value}>{extra.label}</SelectItem> : null}
          </SelectContent>
        </Select>
        {busy || items.isFetching ? <Spinner /> : null}
      </div>
      {items.isError ? (
        <p className="text-xs text-danger">
          {t("api.loadFailed")}{" "}
          <button type="button" className="underline" onClick={() => void items.refetch()}>
            {t("api.retry")}
          </button>
        </p>
      ) : null}
      {parentUrl !== null && items.data && items.data.length === 0 && level !== "street" ? <p className="text-xs text-muted-foreground">{t("api.noneListed")}</p> : null}
      {failed ? (
        <p className="text-xs text-danger">
          {t("api.saveFailed")}{" "}
          <button type="button" className="underline" onClick={() => void save(failed)}>
            {t("api.retry")}
          </button>
        </p>
      ) : null}
    </div>
  );
}

export type LocationValue = PlaceIds;

/**
 * Region, district, ward and street (mtaa, village or shehia) from the
 * Tanzania Locations API, plus a search by name. Changing a level clears
 * the levels below. A street that is not listed can be typed.
 */
export function TzLocationFields({
  value,
  onChange,
  errors,
  required = { region: true, district: true },
  disabled,
  depth = "street",
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors?: Partial<Record<keyof LocationValue, { message?: string } | undefined>>;
  required?: { region?: boolean; district?: boolean };
  disabled?: boolean;
  /** The deepest level the record keeps; the levels below are not shown. */
  depth?: "district" | "ward" | "street";
}) {
  const t = useTranslations("geo");
  const qc = useQueryClient();
  const seq = useRef(0);
  // Picks not saved yet, so the lists below follow at once.
  const [picked, setPicked] = useState<Partial<Record<TzLevel, string | null>>>({});
  const region = useTzLevel("region", "root", value.region_id, picked.region);
  const district = useTzLevel("district", region.url, value.district_id, picked.district);
  const showWard = depth !== "district";
  const showStreet = depth === "street";
  const ward = useTzLevel("ward", showWard ? district.url : null, value.ward_id, picked.ward);
  const street = useTzLevel("street", showStreet ? ward.url : null, value.village_id, picked.street);
  const ORDER: TzLevel[] = ["region", "district", "ward", "street"];
  const IDS: Record<TzLevel, keyof LocationValue> = { region: "region_id", district: "district_id", ward: "ward_id", street: "village_id" };
  const select = (level: TzLevel) => (item: TzItem | null) => {
    const from = ORDER.indexOf(level);
    setPicked((p) => {
      const next: Partial<Record<TzLevel, string | null>> = {};
      ORDER.forEach((l, i) => {
        next[l] = i < from ? p[l] : i === from ? (item?.url ?? null) : null;
      });
      return next;
    });
    // Until the pick is saved, this level and the ones below hold no id.
    const cleared = { ...value };
    ORDER.slice(from).forEach((l) => (cleared[IDS[l]] = null));
    onChange(cleared);
  };
  // Saved: the places are remembered by id, so the picks can go.
  const done = (ids: LocationValue) => {
    setPicked({});
    onChange(ids);
  };
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [typedBusy, setTypedBusy] = useState(false);
  const [typedError, setTypedError] = useState<string | null>(null);

  // A ward with no listed streets: the street can only be typed.
  const noStreets = Boolean(ward.url && street.items.data && street.items.data.length === 0);

  const saveTyped = async () => {
    const name = typed.trim();
    if (!name || !ward.url) return;
    setTypedBusy(true);
    setTypedError(null);
    try {
      const n = ++seq.current;
      const ids = await resolvePlace(ward.url, name, qc);
      if (n !== seq.current) return;
      done(ids);
      setTyping(false);
      setTyped("");
    } catch {
      setTypedError(t("api.saveFailed"));
    } finally {
      setTypedBusy(false);
    }
  };

  const label = (key: keyof LocationValue, text: string, req?: boolean) => (
    <FieldLabel htmlFor={`loc-${key}`}>
      {text}
      {req ? " *" : ""}
    </FieldLabel>
  );
  const err = (key: keyof LocationValue) => (errors?.[key]?.message ? <p className="text-sm text-destructive">{t("required")}</p> : null);

  return (
    <div className="space-y-4">
      <PlaceSearch
        depth={depth}
        disabled={disabled}
        onPicked={(ids) => {
          seq.current++;
          done(ids);
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors?.region_id)}>
          {label("region_id", t("region"), required.region)}
          <TzLevelSelect
            id="loc-region_id"
            level="region"
            state={region}
            seq={seq}
            onSelect={select("region")}
            parentUrl="root"
            disabled={disabled}
            invalid={Boolean(errors?.region_id)}
            onPicked={(ids) => done(ids ?? { region_id: null, district_id: null, ward_id: null, village_id: null })}
          />
          {err("region_id")}
        </Field>
        <Field data-invalid={Boolean(errors?.district_id)}>
          {label("district_id", t("district"), required.district)}
          <TzLevelSelect
            id="loc-district_id"
            level="district"
            state={district}
            seq={seq}
            onSelect={select("district")}
            parentUrl={region.url}
            disabled={disabled}
            invalid={Boolean(errors?.district_id)}
            onPicked={(ids) => done(ids ?? { ...value, district_id: null, ward_id: null, village_id: null })}
          />
          {err("district_id")}
        </Field>
        {showWard ? (
          <Field>
            {label("ward_id", t("ward"))}
            <TzLevelSelect
              id="loc-ward_id"
              level="ward"
              state={ward}
              seq={seq}
              onSelect={select("ward")}
              parentUrl={district.url}
              disabled={disabled}
              onPicked={(ids) => done(ids ?? { ...value, ward_id: null, village_id: null })}
            />
          </Field>
        ) : null}
        {showStreet ? (
          <Field>
            {label("village_id", t("street"))}
            {typing || noStreets ? (
              <div className="space-y-1">
                <div className="flex gap-2">
                  <Input
                    id="loc-village_id"
                    value={typed}
                    maxLength={120}
                    disabled={disabled || typedBusy || !ward.url}
                    placeholder={t("api.typeStreet")}
                    onChange={(e) => setTyped(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void saveTyped();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" disabled={disabled || typedBusy || !typed.trim() || !ward.url} onClick={() => void saveTyped()}>
                    {typedBusy ? <Spinner /> : null}
                    {t("api.useStreet")}
                  </Button>
                </div>
                {street.saved && value.village_id ? <p className="text-xs text-muted-foreground">{t("api.savedStreet", { name: street.saved.name })}</p> : null}
                {noStreets ? <p className="text-xs text-muted-foreground">{t("api.noStreets")}</p> : null}
                {!noStreets ? (
                  <button type="button" className="text-xs text-brand-accent underline-offset-2 hover:underline" onClick={() => setTyping(false)}>
                    {t("api.backToList")}
                  </button>
                ) : null}
                {typedError ? <p className="text-xs text-danger">{typedError}</p> : null}
              </div>
            ) : (
              <TzLevelSelect
                id="loc-village_id"
                level="street"
                state={street}
                seq={seq}
                onSelect={select("street")}
                parentUrl={ward.url}
                disabled={disabled}
                onPicked={(ids) => done(ids ?? { ...value, village_id: null })}
                extra={{ value: TYPE, label: t("api.notListed"), onPick: () => setTyping(true) }}
              />
            )}
          </Field>
        ) : null}
      </div>
      <TzCredit />
    </div>
  );
}

/** Find a region, district, ward or street by name; picking one fills every level. */
const DEPTH: Record<string, number> = { region: 0, district: 1, ward: 2, street: 3, place: 3 };

function PlaceSearch({ onPicked, disabled, depth = "street" }: { onPicked: (ids: PlaceIds) => void; disabled?: boolean; depth?: "district" | "ward" | "street" }) {
  const t = useTranslations("geo");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  // Search once typing pauses.
  useEffect(() => {
    const h = setTimeout(() => setTerm(q), 400);
    return () => clearTimeout(h);
  }, [q]);
  const hits = useTzSearch(open ? term : "");

  const pick = async (url: string) => {
    setBusy(true);
    setError(null);
    try {
      onPicked(await resolvePlace(url, null, qc));
      setOpen(false);
      setQ("");
    } catch {
      setError(t("api.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={q}
          disabled={disabled || busy}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          placeholder={t("api.searchPlaceholder")}
          aria-label={t("api.searchPlaceholder")}
          className="pl-8"
        />
      </div>
      {open && term.trim().length >= 2 ? (
        <div className="rounded-md border">
          {hits.isFetching || busy ? (
            <p className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
              <Spinner />
              {t("api.searching")}
            </p>
          ) : hits.isError ? (
            <p className="p-2 text-sm text-danger">{t("api.loadFailed")}</p>
          ) : !hits.data?.length ? (
            <p className="p-2 text-sm text-muted-foreground">{t("api.noResults")}</p>
          ) : (
            <ul className="max-h-56 overflow-y-auto">
              {hits.data
                .filter((h) => (h.level !== "place" || h.url) && DEPTH[h.level] <= DEPTH[depth])
                .map((h) => (
                  <li key={`${h.level}:${h.url}:${h.name}`}>
                    <button type="button" className="w-full px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => void pick(h.url)}>
                      <span className="font-medium">{h.name}</span>{" "}
                      <span className="text-xs text-muted-foreground">
                        {t(`api.levels.${h.level}`)}
                        {h.parents.length ? `, ${[...h.parents].reverse().map((p) => p.name).join(", ")}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

/** A region from the API, for forms that hold the app's region id. */
export function TzRegionPick({
  id,
  value,
  onChange,
  allowNone,
  disabled,
  invalid,
}: {
  id: string;
  value: number | null;
  onChange: (regionId: number | null) => void;
  allowNone?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const state = useTzLevel("region", "root", value);
  return <TzLevelSelect id={id} level="region" state={state} parentUrl="root" allowNone={allowNone} disabled={disabled} invalid={invalid} onPicked={(ids) => onChange(ids?.region_id ?? null)} />;
}

/** A district of the region in `regionId`, from the API. */
export function TzDistrictPick({
  id,
  regionId,
  value,
  onChange,
  allowNone,
  disabled,
  invalid,
}: {
  id: string;
  regionId: number | null;
  value: number | null;
  onChange: (districtId: number | null) => void;
  allowNone?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const region = useTzLevel("region", "root", regionId);
  const state = useTzLevel("district", region.url, value);
  return (
    <TzLevelSelect
      id={id}
      level="district"
      state={state}
      parentUrl={region.url}
      allowNone={allowNone}
      disabled={disabled || !regionId}
      invalid={invalid}
      onPicked={(ids) => onChange(ids?.district_id ?? null)}
    />
  );
}
