import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { getMeta, parse, setMeta } from "@/lib/db";
import { districtsOf, getReference, villagesOf, wardsOf } from "@/lib/repo";
import { TZ_CREDIT, tzChildren, tzRegions, type TzItem } from "@/lib/shared/tz-api";
import { colors } from "@/theme";

export type TzPicked = {
  region_id: number | null;
  district_id: number | null;
  ward_id: number | null;
  village_id: number | null;
  /** Deepest url picked (or the ward's url with a typed street); the server fills the ids it does not know yet. */
  location: { url: string; street_name?: string | null } | null;
  village_name: string | null;
};

type Level = { url: string; name: string } | null;
const TYPE = "__type__";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One API list, kept on the phone so it still works without signal. */
function useTzList(parentUrl: string | "root" | null) {
  const key = parentUrl ? `tz:${parentUrl}` : null;
  const [items, setItems] = useState<TzItem[] | null>(() => (key ? parse<TzItem[] | null>(getMeta(key), null) : null));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shownFor, setShownFor] = useState(key);
  if (key !== shownFor) {
    setShownFor(key);
    setItems(key ? parse<TzItem[] | null>(getMeta(key), null) : null);
    setFailed(false);
  }
  useEffect(() => {
    if (!key || !parentUrl) return;
    let live = true;
    setLoading(true);
    (parentUrl === "root" ? tzRegions() : tzChildren(parentUrl))
      .then((fresh) => {
        if (!live) return;
        setMeta(key, JSON.stringify(fresh));
        setItems(fresh);
        setFailed(false);
      })
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [key, parentUrl]);
  return { items, loading, failed };
}

/**
 * Region, district, ward and street from the Tanzania Locations API. The
 * ids the phone already knows are filled by name; the rest come back from
 * the server after sync. Without signal and nothing saved, `fallback` (the
 * phone's own lists) is shown instead.
 */
export function TzLocationFields({
  initial,
  onChange,
  errors,
  fallback,
}: {
  initial: { region_id: number | null; district_id: number | null; ward_id: number | null; village_id: number | null; village_name: string | null };
  onChange: (next: TzPicked) => void;
  errors?: { region_id?: string; district_id?: string };
  fallback: React.ReactNode;
}) {
  const { t } = useI18n();
  const regions = useTzList("root");
  const [region, setRegion] = useState<Level>(null);
  const [district, setDistrict] = useState<Level>(null);
  const [ward, setWard] = useState<Level>(null);
  const [street, setStreet] = useState<Level>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const districts = useTzList(region?.url ?? null);
  const wards = useTzList(district?.url ?? null);
  const streets = useTzList(ward?.url ?? null);

  // An existing farmer: find the saved places in the lists by name.
  const refName = (list: { id: number; name: string }[] | null | undefined, id: number | null) => (id ? (list ?? []).find((x) => x.id === id)?.name : undefined);
  const [seeded, setSeeded] = useState({ region: false, district: false, ward: false, street: false });
  useEffect(() => {
    const name = refName(getReference("regions"), initial.region_id);
    if (seeded.region || !regions.items) return;
    setSeeded((s) => ({ ...s, region: true }));
    const hit = name ? regions.items.find((r) => same(r.name, name)) : undefined;
    if (hit) setRegion({ url: hit.url, name: hit.name });
  }, [regions.items, seeded.region, initial.region_id]);
  useEffect(() => {
    if (seeded.district || !districts.items || !region) return;
    setSeeded((s) => ({ ...s, district: true }));
    const name = refName(getReference("districts"), initial.district_id);
    const hit = name ? districts.items.find((r) => same(r.name, name)) : undefined;
    if (hit) setDistrict({ url: hit.url, name: hit.name });
  }, [districts.items, seeded.district, region, initial.district_id]);
  useEffect(() => {
    if (seeded.ward || !wards.items || !district) return;
    setSeeded((s) => ({ ...s, ward: true }));
    const name = refName(getReference("wards"), initial.ward_id);
    const hit = name ? wards.items.find((r) => same(r.name, name)) : undefined;
    if (hit) setWard({ url: hit.url, name: hit.name });
  }, [wards.items, seeded.ward, district, initial.ward_id]);
  useEffect(() => {
    if (seeded.street || !streets.items || !ward) return;
    setSeeded((s) => ({ ...s, street: true }));
    const name = initial.village_name;
    const hit = name ? streets.items.find((r) => same(r.name, name)) : undefined;
    if (hit) setStreet({ url: hit.url, name: hit.name });
    else if (name) {
      setTyping(true);
      setTyped(name);
    }
  }, [streets.items, seeded.street, ward, initial.village_name]);

  // Tell the form whenever the picked place changes.
  useEffect(() => {
    if (!regions.items) return;
    const regionId = region ? (getReference("regions") ?? []).find((r) => same(r.name, region.name))?.id ?? null : null;
    const districtId = district && regionId ? districtsOf(regionId).find((d) => same(d.name, district.name))?.id ?? null : null;
    const wardId = ward && districtId ? wardsOf(districtId).find((w) => same(w.name, ward.name))?.id ?? null : null;
    const streetName = street?.name ?? (typing && typed.trim() ? typed.trim() : null);
    const villageId = streetName && wardId ? villagesOf(wardId).find((v) => same(v.name, streetName))?.id ?? null : null;
    const deepest = street?.url ?? ward?.url ?? district?.url ?? region?.url ?? null;
    onChange({
      region_id: regionId,
      district_id: districtId,
      ward_id: wardId,
      village_id: villageId,
      location: deepest ? (!street && ward && streetName ? { url: ward.url, street_name: streetName } : { url: deepest }) : null,
      village_name: streetName,
    });
    // onChange is the form's setter; the places decide when to call it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions.items, region, district, ward, street, typing, typed]);

  if (!regions.items) {
    return (
      <View style={{ gap: 12 }}>
        {regions.loading ? <T color={colors.mutedForeground}>{t("geoApi.loading")}</T> : <T color={colors.mutedForeground}>{t("geoApi.offline")}</T>}
        {fallback}
      </View>
    );
  }

  const opts = (list: TzItem[] | null) => (list ?? []).map((i) => ({ value: i.url, label: i.name }));
  const find = (list: TzItem[] | null, url: string | null) => (url ? (list ?? []).find((i) => i.url === url) : undefined);
  const noStreets = Boolean(ward && streets.items && streets.items.length === 0);

  return (
    <View style={{ gap: 12 }}>
      <SelectField
        label={t("farmers.region")}
        required
        value={region?.url ?? null}
        options={opts(regions.items)}
        error={errors?.region_id}
        onChange={(v) => {
          const it = find(regions.items, v);
          setRegion(it ? { url: it.url, name: it.name } : null);
          setDistrict(null);
          setWard(null);
          setStreet(null);
          setTyping(false);
        }}
      />
      <SelectField
        label={t("farmers.district")}
        required
        disabled={!region}
        value={district?.url ?? null}
        options={opts(districts.items)}
        error={errors?.district_id}
        hint={districts.failed && !districts.items ? t("geoApi.listFailed") : undefined}
        onChange={(v) => {
          const it = find(districts.items, v);
          setDistrict(it ? { url: it.url, name: it.name } : null);
          setWard(null);
          setStreet(null);
          setTyping(false);
        }}
      />
      <SelectField
        label={t("farmers.ward")}
        disabled={!district}
        value={ward?.url ?? null}
        options={opts(wards.items)}
        hint={wards.failed && !wards.items ? t("geoApi.listFailed") : undefined}
        onChange={(v) => {
          const it = find(wards.items, v);
          setWard(it ? { url: it.url, name: it.name } : null);
          setStreet(null);
          setTyping(false);
        }}
      />
      {typing || noStreets ? (
        <View style={{ gap: 4 }}>
          <TextField label={t("geoApi.street")} value={typed} onChangeText={setTyped} placeholder={t("geoApi.typeStreet")} autoCapitalize="words" />
          {noStreets ? <T color={colors.mutedForeground}>{t("geoApi.noStreets")}</T> : null}
          {!noStreets ? (
            <Pressable accessibilityRole="button" onPress={() => setTyping(false)}>
              <T color={colors.accent}>{t("geoApi.backToList")}</T>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <SelectField
          label={t("geoApi.street")}
          disabled={!ward}
          value={street?.url ?? null}
          options={[...opts(streets.items), ...(ward ? [{ value: TYPE, label: t("geoApi.notListed") }] : [])]}
          hint={streets.failed && !streets.items ? t("geoApi.listFailed") : undefined}
          onChange={(v) => {
            if (v === TYPE) {
              setStreet(null);
              setTyping(true);
              return;
            }
            const it = find(streets.items, v);
            setStreet(it ? { url: it.url, name: it.name } : null);
          }}
        />
      )}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(TZ_CREDIT.href)}>
        <T color={colors.mutedForeground}>{TZ_CREDIT.text}</T>
      </Pressable>
    </View>
  );
}
